import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface HomeLink {
  label: string;
  href: string;
}

export interface PaperConfig {
  /** Root directory containing the paper source files */
  rootDir: string;
  /** Main manuscript Markdown file (relative to rootDir) */
  entry: string;
  /** Optional supplementary Markdown file (relative to rootDir) */
  supplement?: string;
  /** Optional BibTeX bibliography file (relative to rootDir) */
  bib?: string;
  /** Built-in theme name ("editorial" | "slate") or path to custom theme dir */
  theme: string;
  /** Optional link back to lab / org homepage at top of Contents rail */
  home?: HomeLink;
  /** Output directory for static build (relative to rootDir) */
  out_dir: string;
  /** Interactive figure components directory (relative to rootDir) */
  viz_dir: string;
  /** Static figures / auto-rendered PNG fallbacks directory (relative to rootDir) */
  figures_dir: string;
  /** Optional per-paper overrides.css path (relative to rootDir) */
  overrides?: string;
  /** Citation style ("numeric" | "author-year") */
  citation_style: "numeric" | "author-year";
}

export interface RawConfigFile {
  entry?: string;
  supplement?: string;
  bib?: string;
  theme?: string;
  home?: HomeLink;
  out_dir?: string;
  viz_dir?: string;
  figures_dir?: string;
  overrides?: string;
  citation_style?: "numeric" | "author-year";
}

const CONFIG_FILENAMES = ["paperpress.config.yaml", "paperpress.config.yml", "press.config.yaml", "press.config.yml"];

export function loadConfig(dir: string): PaperConfig {
  const rootDir = path.resolve(dir);
  let raw: RawConfigFile = {};

  for (const name of CONFIG_FILENAMES) {
    const candidate = path.join(rootDir, name);
    if (fs.existsSync(candidate)) {
      const parsed = yaml.load(fs.readFileSync(candidate, "utf8"));
      if (parsed && typeof parsed === "object") {
        raw = parsed as RawConfigFile;
      }
      break;
    }
  }

  let entry = raw.entry;
  if (!entry) {
    for (const fallback of ["paper.md", "manuscript.md", "index.md"]) {
      if (fs.existsSync(path.join(rootDir, fallback))) {
        entry = fallback;
        break;
      }
    }
  }
  if (!entry) {
    throw new Error(
      `No entry Markdown file found in ${rootDir}. Create paperpress.config.yaml with 'entry: paper.md' or add paper.md.`
    );
  }

  const overridesCandidate = raw.overrides ?? (fs.existsSync(path.join(rootDir, "overrides.css")) ? "overrides.css" : undefined);

  return {
    rootDir,
    entry,
    supplement: raw.supplement,
    bib: raw.bib,
    theme: raw.theme ?? "editorial",
    home: raw.home,
    out_dir: raw.out_dir ?? "dist",
    viz_dir: raw.viz_dir ?? "viz",
    figures_dir: raw.figures_dir ?? "figures",
    overrides: overridesCandidate,
    citation_style: raw.citation_style ?? "numeric",
  };
}
