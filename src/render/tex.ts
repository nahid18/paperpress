import { CompiledDocument, parseFrontmatter } from "../markdown.js";

function escapeTex(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function inlineMdToTex(line: string): string {
  // Preserve inline math $...$ while escaping surrounding text
  const mathParts: string[] = [];
  let masked = line.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (m) => {
    const idx = mathParts.push(m) - 1;
    return `@@MATH${idx}@@`;
  });

  // Preserve inline code `...`
  const codeParts: string[] = [];
  masked = masked.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeParts.push(`\\texttt{${escapeTex(code)}}`) - 1;
    return `@@CODE${idx}@@`;
  });

  // Preserve citations & cross-references [@key1; @key2] or [@fig:slug]
  const refParts: string[] = [];
  masked = masked.replace(/\[(@[A-Za-z0-9_.:-]+(?:\s*;\s*@[A-Za-z0-9_.:-]+)*)\]/g, (_, inner) => {
    const keys = inner
      .split(";")
      .map((s: string) => s.trim().replace(/^@/, ""))
      .filter(Boolean);
    const allXrefs = keys.every((k: string) => /^(fig|tbl|sec):/.test(k));
    const tex = allXrefs
      ? keys.map((k: string) => `\\ref{${k}}`).join(", ")
      : `\\cite{${keys.join(",")}}`;
    const idx = refParts.push(tex) - 1;
    return `@@REF${idx}@@`;
  });

  // Preserve links [text](url)
  const linkParts: string[] = [];
  masked = masked.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const idx = linkParts.push(`\\href{${url}}{${escapeTex(label)}}`) - 1;
    return `@@LINK${idx}@@`;
  });

  // Bold & italic
  const fmtParts: string[] = [];
  masked = masked.replace(/\*\*([^*]+)\*\*/g, (_, inner) => {
    const idx = fmtParts.push(`\\textbf{${escapeTex(inner)}}`) - 1;
    return `@@FMT${idx}@@`;
  });
  masked = masked.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, (_, inner) => {
    const idx = fmtParts.push(`\\emph{${escapeTex(inner)}}`) - 1;
    return `@@FMT${idx}@@`;
  });

  let out = escapeTex(masked);
  out = out.replace(/@@FMT(\d+)@@/g, (_, i) => fmtParts[Number(i)]);
  out = out.replace(/@@LINK(\d+)@@/g, (_, i) => linkParts[Number(i)]);
  out = out.replace(/@@REF(\d+)@@/g, (_, i) => refParts[Number(i)]);
  out = out.replace(/@@CODE(\d+)@@/g, (_, i) => codeParts[Number(i)]);
  out = out.replace(/@@MATH(\d+)@@/g, (_, i) => mathParts[Number(i)]);
  return out;
}

/**
 * Emit a clean, submission-ready LaTeX article (.tex) using the static PNG
 * figure fallbacks (\includegraphics) and BibTeX references (\cite).
 */
export function renderLatex(doc: CompiledDocument, bibFileName?: string): string {
  const fm = doc.frontmatter;
  const { content } = parseFrontmatter(doc.rawMarkdown.startsWith("---") ? doc.rawMarkdown : `---\n---\n${doc.rawMarkdown}`);

  const authorLines = fm.authors.map((a) => {
    const aff = Array.isArray(a.affiliation)
      ? a.affiliation.join(",")
      : a.affiliation !== undefined
        ? String(a.affiliation)
        : "";
    const star = a.corresponding ? "*" : "";
    const opt = aff ? `[${aff}]` : "";
    return `\\author${opt}{${escapeTex(a.name)}${star}}`;
  });

  const affLines = fm.affiliations.map((aff) => `\\affil[${escapeTex(aff.id)}]{${escapeTex(aff.text)}}`);

  const lines = content.split(/\r?\n/);
  const body: string[] = [];
  let i = 0;
  let inAbstract = false;
  let figIndex = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Display math block $$ ... $$
    if (line.trim().startsWith("$$")) {
      if (line.trim().length > 4 && line.trim().endsWith("$$")) {
        body.push(`\\[\n${line.trim().slice(2, -2).trim()}\n\\]`);
        i++;
        continue;
      }
      const mathBuf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith("$$")) {
        mathBuf.push(lines[i]);
        i++;
      }
      i++;
      body.push(`\\[\n${mathBuf.join("\n")}\n\\]`);
      continue;
    }

    // Fenced directive :::figure{...} or :::table{...}
    const dirMatch = line.match(/^:::(figure|table|callout|note)(?:\{([^}]*)\})?\s*$/);
    if (dirMatch) {
      const kind = dirMatch[1];
      const attrStr = dirMatch[2] ?? "";
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ":::") {
        inner.push(lines[i]);
        i++;
      }
      i++;

      if (kind === "figure") {
        const spec = doc.figures[figIndex++];
        const imgPath = spec ? spec.staticFallbackPath : "figures/figure.png";
        const label = spec ? spec.rawLabel : `fig:${figIndex}`;
        const caption = inlineMdToTex(inner.join(" ").trim());
        body.push(
          [
            "\\begin{figure}[htbp]",
            "  \\centering",
            `  \\includegraphics[width=\\textwidth]{${imgPath}}`,
            `  \\caption{${caption}}`,
            `  \\label{${label}}`,
            "\\end{figure}",
          ].join("\n")
        );
      } else if (kind === "table") {
        const idMatch = attrStr.match(/#([A-Za-z0-9_:-]+)/);
        const label = idMatch ? idMatch[1] : "tbl:table";
        const tableLines = inner.filter((l) => l.trim().startsWith("|"));
        const captionLines = inner.filter((l) => l.trim() && !l.trim().startsWith("|"));
        const caption = inlineMdToTex(captionLines.join(" ").trim());

        const rows = tableLines
          .filter((l) => !/^\|[\s:|-]+\|$/.test(l.trim()))
          .map((l) =>
            l
              .trim()
              .replace(/^\||\|$/g, "")
              .split("|")
              .map((c) => inlineMdToTex(c.trim()))
          );
        const cols = rows[0]?.length ?? 1;
        const colSpec = "l".repeat(cols);
        const texRows = rows.map((r, idx) => r.join(" & ") + (idx === 0 ? " \\\\ \\midrule" : " \\\\"));
        body.push(
          [
            "\\begin{table}[htbp]",
            "  \\centering",
            `  \\caption{${caption}}`,
            `  \\label{${label}}`,
            `  \\begin{tabular}{${colSpec}}`,
            "    \\toprule",
            ...texRows.map((r) => `    ${r}`),
            "    \\bottomrule",
            "  \\end{tabular}",
            "\\end{table}",
          ].join("\n")
        );
      } else {
        body.push(`\\begin{quote}\n${inlineMdToTex(inner.join(" ").trim())}\n\\end{quote}`);
      }
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.+?)(?:\s*\{[^}]*\})?\s*$/);
    if (hMatch) {
      if (inAbstract) {
        body.push("\\end{abstract}\n");
        inAbstract = false;
      }
      const level = hMatch[1].length;
      const title = hMatch[2].trim();
      const lower = title.toLowerCase();
      if (level === 1 && lower === "abstract") {
        body.push("\\begin{abstract}");
        inAbstract = true;
      } else if (level === 1) {
        const starred = lower === "acknowledgments" || lower === "acknowledgements" ? "*" : "";
        body.push(`\\section${starred}{${escapeTex(title)}}`);
      } else if (level === 2) {
        body.push(`\\subsection{${escapeTex(title)}}`);
      } else if (level === 3) {
        body.push(`\\subsubsection{${escapeTex(title)}}`);
      } else {
        body.push(`\\paragraph{${escapeTex(title)}}`);
      }
      i++;
      continue;
    }

    // Bullet lists
    if (/^\s*[-*]\s+/.test(line)) {
      body.push("\\begin{itemize}");
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        body.push(`  \\item ${inlineMdToTex(lines[i].replace(/^\s*[-*]\s+/, ""))}`);
        i++;
      }
      body.push("\\end{itemize}");
      continue;
    }

    // Blank line
    if (!line.trim()) {
      body.push("");
      i++;
      continue;
    }

    body.push(inlineMdToTex(line));
    i++;
  }

  if (inAbstract) body.push("\\end{abstract}");

  const bibBlock = bibFileName
    ? `\n\\bibliographystyle{unsrt}\n\\bibliography{${bibFileName.replace(/\.bib$/i, "")}}\n`
    : "";

  return `\\documentclass[11pt,letterpaper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[margin=0.85in]{geometry}
\\usepackage{amsmath,amssymb}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage{authblk}
\\usepackage[hidelinks]{hyperref}

\\title{${escapeTex(fm.title)}}
${authorLines.join("\n")}
${affLines.join("\n")}
\\date{${escapeTex(fm.date ?? "\\today")}}

\\begin{document}
\\maketitle

${body.join("\n")}
${bibBlock}
\\end{document}
`;
}
