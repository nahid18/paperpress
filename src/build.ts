import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, PaperConfig } from "./config.js";
import { BibEntry, parseBibTeX } from "./bibtex.js";
import {
  compileMarkdown,
  CompiledDocument,
  createRegistry,
  FigureSpec,
  scanDocumentLabels,
} from "./markdown.js";
import { renderHtmlPage } from "./render/html.js";

export interface BuildOptions {
  liveReload?: boolean;
  outDirOverride?: string;
}

export interface BuildResult {
  config: PaperConfig;
  outDir: string;
  mainDoc: CompiledDocument;
  suppDoc?: CompiledDocument;
  allFigures: FigureSpec[];
  durationMs: number;
}

export function getPackageRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Works whether running from dist/src/build.js or src/build.ts
  let cur = here;
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(cur, "package.json"))) return cur;
    cur = path.dirname(cur);
  }
  return path.resolve(here, "..");
}

function copyDirRecursive(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function copyBundledFonts(pkgRoot: string, destFontsDir: string): void {
  fs.mkdirSync(destFontsDir, { recursive: true });
  const fontMap: Array<[string, string]> = [
    ["@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.woff2", "ibm-plex-serif-400.woff2"],
    ["@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-italic.woff2", "ibm-plex-serif-400-italic.woff2"],
    ["@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-600-normal.woff2", "ibm-plex-serif-600.woff2"],
    ["@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-600-italic.woff2", "ibm-plex-serif-600-italic.woff2"],
    ["@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", "ibm-plex-sans-400.woff2"],
    ["@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-italic.woff2", "ibm-plex-sans-400-italic.woff2"],
    ["@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2", "ibm-plex-sans-500.woff2"],
    ["@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", "ibm-plex-sans-600.woff2"],
    ["@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "ibm-plex-mono-400.woff2"],
    ["@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", "ibm-plex-mono-500.woff2"],
    ["@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2", "ibm-plex-mono-600.woff2"],
  ];

  const nm = path.join(pkgRoot, "node_modules");
  for (const [relSrc, outName] of fontMap) {
    const src = path.join(nm, relSrc);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(destFontsDir, outName));
    }
  }
}

function copyKatexAssets(pkgRoot: string, destKatexDir: string): void {
  const katexDist = path.join(pkgRoot, "node_modules", "katex", "dist");
  if (!fs.existsSync(katexDist)) return;
  fs.mkdirSync(destKatexDir, { recursive: true });
  const cssSrc = path.join(katexDist, "katex.min.css");
  if (fs.existsSync(cssSrc)) {
    fs.copyFileSync(cssSrc, path.join(destKatexDir, "katex.min.css"));
  }
  copyDirRecursive(path.join(katexDist, "fonts"), path.join(destKatexDir, "fonts"));
}

function resolveThemeDir(pkgRoot: string, config: PaperConfig): string {
  const builtIn = path.join(pkgRoot, "themes", config.theme);
  if (fs.existsSync(path.join(builtIn, "tokens.css"))) return builtIn;
  const localTheme = path.resolve(config.rootDir, config.theme);
  if (fs.existsSync(path.join(localTheme, "tokens.css"))) return localTheme;
  throw new Error(`Theme "${config.theme}" not found (checked ${builtIn} and ${localTheme}).`);
}

export async function buildPaper(dir: string, options: BuildOptions = {}): Promise<BuildResult> {
  const t0 = Date.now();
  const pkgRoot = getPackageRoot();
  const config = loadConfig(dir);
  const outDir = options.outDirOverride
    ? path.resolve(options.outDirOverride)
    : path.resolve(config.rootDir, config.out_dir);

  const mainMdPath = path.resolve(config.rootDir, config.entry);
  if (!fs.existsSync(mainMdPath)) {
    throw new Error(`Entry file not found: ${mainMdPath}`);
  }
  const mainMarkdown = fs.readFileSync(mainMdPath, "utf8");

  let suppMarkdown: string | undefined;
  if (config.supplement) {
    const suppPath = path.resolve(config.rootDir, config.supplement);
    if (fs.existsSync(suppPath)) {
      suppMarkdown = fs.readFileSync(suppPath, "utf8");
    }
  }

  let bib: Map<string, BibEntry> = new Map();
  if (config.bib) {
    const bibPath = path.resolve(config.rootDir, config.bib);
    if (fs.existsSync(bibPath)) {
      bib = parseBibTeX(fs.readFileSync(bibPath, "utf8"));
    }
  }

  // Pass 1: Register all labels across main + supplement so cross-references work both ways
  const registry = createRegistry();
  scanDocumentLabels(mainMarkdown, "main", registry);
  if (suppMarkdown) {
    scanDocumentLabels(suppMarkdown, "supplement", registry);
  }

  // Pass 2: Compile main + supplement
  const mainDoc = await compileMarkdown(mainMarkdown, {
    page: "main",
    registry,
    bib,
    citationStyle: config.citation_style,
    assetPrefix: "",
  });

  let suppDoc: CompiledDocument | undefined;
  if (suppMarkdown) {
    suppDoc = await compileMarkdown(suppMarkdown, {
      page: "supplement",
      registry,
      bib,
      citationStyle: config.citation_style,
      assetPrefix: "../",
    });
  }

  // Prepare output directory
  fs.mkdirSync(outDir, { recursive: true });

  // Copy structural CSS, theme tokens, optional overrides
  fs.copyFileSync(path.join(pkgRoot, "styles", "paperpress.css"), path.join(outDir, "paperpress.css"));
  const themeDir = resolveThemeDir(pkgRoot, config);
  fs.copyFileSync(path.join(themeDir, "tokens.css"), path.join(outDir, "tokens.css"));

  const overrideParts: string[] = [];
  const themeOverrides = path.join(themeDir, "overrides.css");
  if (fs.existsSync(themeOverrides)) {
    overrideParts.push(fs.readFileSync(themeOverrides, "utf8"));
  }
  if (config.overrides) {
    const paperOverrides = path.resolve(config.rootDir, config.overrides);
    if (fs.existsSync(paperOverrides)) {
      overrideParts.push(fs.readFileSync(paperOverrides, "utf8"));
    }
  }
  const hasOverrides = overrideParts.length > 0;
  if (hasOverrides) {
    fs.writeFileSync(path.join(outDir, "overrides.css"), overrideParts.join("\n\n"), "utf8");
  }

  // Copy self-hosted fonts & theme-specific fonts
  copyBundledFonts(pkgRoot, path.join(outDir, "fonts"));
  copyDirRecursive(path.join(themeDir, "fonts"), path.join(outDir, "fonts"));

  // Vendor KaTeX assets
  copyKatexAssets(pkgRoot, path.join(outDir, "assets", "katex"));

  // Copy figures: static assets, bundled charts/zoom libs, and paper's viz/ modules
  const distFiguresDir = path.join(outDir, "figures");
  fs.mkdirSync(distFiguresDir, { recursive: true });
  copyDirRecursive(path.join(pkgRoot, "lib"), path.join(distFiguresDir, "lib"));
  copyDirRecursive(path.resolve(config.rootDir, config.figures_dir), distFiguresDir);
  copyDirRecursive(path.resolve(config.rootDir, config.viz_dir), distFiguresDir);

  // Render HTML pages
  const mainHtml = renderHtmlPage({
    doc: mainDoc,
    mainFrontmatter: mainDoc.frontmatter,
    bib,
    allCitationKeys: registry.citationOrder,
    hasSupplement: Boolean(suppDoc),
    supplementToc: suppDoc?.toc,
    home: config.home,
    assetPrefix: "",
    hasOverrides,
    liveReload: options.liveReload,
  });
  fs.writeFileSync(path.join(outDir, "index.html"), mainHtml, "utf8");

  if (suppDoc) {
    const suppOutDir = path.join(outDir, "supplement");
    fs.mkdirSync(suppOutDir, { recursive: true });
    const suppHtml = renderHtmlPage({
      doc: suppDoc,
      mainFrontmatter: mainDoc.frontmatter,
      bib,
      allCitationKeys: registry.citationOrder,
      hasSupplement: true,
      home: config.home,
      assetPrefix: "../",
      hasOverrides,
      liveReload: options.liveReload,
    });
    fs.writeFileSync(path.join(suppOutDir, "index.html"), suppHtml, "utf8");
  }

  // Ensure GitHub Pages serves everything cleanly without Jekyll interference
  fs.writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");

  const allFigures = [...mainDoc.figures, ...(suppDoc?.figures ?? [])];
  return {
    config,
    outDir,
    mainDoc,
    suppDoc,
    allFigures,
    durationMs: Date.now() - t0,
  };
}
