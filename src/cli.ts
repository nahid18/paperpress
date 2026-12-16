import fs from "node:fs";
import path from "node:path";
import { buildPaper } from "./build.js";
import { startPreviewServer } from "./preview.js";
import { captureFigureFallbacks, exportPdf } from "./browser.js";
import { renderLatex } from "./render/tex.js";
import { initPaperProject } from "./init.js";

const HELP = `paperpress — interactive web paper compiler

Usage:
  paperpress init <dir>                 Scaffold a new interactive paper project
  paperpress preview [dir] [--port N]   Start live-reloading preview server (default port 8000)
  paperpress build [dir] [--out dir]    Build self-contained static site into dist/
  paperpress figures [dir]              Capture 2x DPI static PNG fallbacks via headless Chrome/Edge
  paperpress pdf [dir] [--out file]     Build + headless-print publication PDF (using static fallbacks)
  paperpress tex [dir] [--out file]     Emit submission-ready LaTeX (.tex) referencing static fallbacks
  paperpress --help                     Show this message
`;

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq >= 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (i + 1 < args.length && !args[i + 1].startsWith("-")) {
        flags[a.slice(2)] = args[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    } else if (a === "-h") {
      flags.help = true;
    } else if (a === "-v") {
      flags.version = true;
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

export async function runCli(argv: string[]): Promise<void> {
  const { positional, flags } = parseFlags(argv);
  const cmd = positional[0];

  if (!cmd || flags.help || cmd === "help") {
    console.log(HELP);
    return;
  }
  if (flags.version || cmd === "version") {
    console.log("paperpress 0.1.0");
    return;
  }

  const targetDir = positional[1] ?? ".";

  switch (cmd) {
    case "init": {
      if (!positional[1]) {
        throw new Error("Usage: paperpress init <dir>");
      }
      initPaperProject(positional[1]);
      break;
    }
    case "build": {
      const outDirOverride = typeof flags.out === "string" ? flags.out : undefined;
      const res = await buildPaper(targetDir, { outDirOverride });
      console.log(
        `[paperpress] Built "${res.mainDoc.frontmatter.title}" (${res.allFigures.length} figures) -> ${res.outDir} in ${res.durationMs}ms`
      );
      break;
    }
    case "preview": {
      const port = typeof flags.port === "string" ? Number(flags.port) : 8000;
      await startPreviewServer(targetDir, port);
      break;
    }
    case "figures": {
      const files = await captureFigureFallbacks(targetDir);
      console.log(`[paperpress] Captured ${files.length} static figure PNG(s).`);
      break;
    }
    case "pdf": {
      const outFile = typeof flags.out === "string" ? flags.out : undefined;
      await exportPdf(targetDir, outFile);
      break;
    }
    case "tex": {
      const res = await buildPaper(targetDir);
      const tex = renderLatex(res.mainDoc, res.config.bib);
      const defaultName = `${path.basename(res.config.entry, path.extname(res.config.entry))}.tex`;
      const outFile = typeof flags.out === "string" ? path.resolve(flags.out) : path.join(res.config.rootDir, defaultName);
      fs.writeFileSync(outFile, tex, "utf8");
      console.log(`[paperpress] Emitted LaTeX source -> ${outFile}`);
      break;
    }
    default:
      throw new Error(`Unknown command "${cmd}". Run "paperpress --help" for usage.`);
  }
}
