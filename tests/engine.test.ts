import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseBibTeX, formatReferenceHtml } from "../src/bibtex.js";
import { compileMarkdown, createRegistry, scanDocumentLabels } from "../src/markdown.js";
import { buildPaper } from "../src/build.js";
import { renderLatex } from "../src/render/tex.js";
import { initPaperProject } from "../src/init.js";

test("BibTeX parser handles multiple authors, accents, and DOI links", () => {
  const bib = parseBibTeX(`
@article{smith2025,
  author = {Jos\\'{e} Garc\\'{i}a and Jane Doe and Alan Turing},
  title = {Microbial {DNA} replication at single-cell resolution},
  journal = {Nature Methods},
  year = {2025},
  volume = {22},
  pages = {100--112},
  doi = {10.1038/s41592-025-00001-1}
}
`);
  const entry = bib.get("smith2025");
  assert.ok(entry);
  assert.equal(entry.authors.length, 3);
  assert.equal(entry.year, "2025");
  assert.equal(entry.pages, "100–112");
  const html = formatReferenceHtml(entry);
  assert.match(html, /García J/);
  assert.match(html, /<em>Nature Methods<\/em> 22: 100–112/);
  assert.match(html, /https:\/\/doi\.org\/10\.1038/);
});

test("Markdown compiler resolves citations, cross-page xrefs, directives, and KaTeX", async () => {
  const bib = parseBibTeX(`
@article{a2020, author = {A Author}, title = {Paper A}, journal = {J1}, year = {2020} }
@article{b2021, author = {B Author}, title = {Paper B}, journal = {J2}, year = {2021} }
@article{c2022, author = {C Author}, title = {Paper C}, journal = {J3}, year = {2022} }
`);
  const mainMd = `---
title: Test Paper
authors:
  - name: Ada Lovelace
date: 2026-12-16
---

# Abstract

Summary [@a2020; @b2021; @c2022].

# Introduction

See [@fig:main1], [@tbl:t1], [@sec:methods], and supplement [@fig:s1]. Inline math $E = mc^2$.

:::figure{#fig:main1 component=my-plot dataset=d1 alpha=0.5}
**Interactive plot.** Caption here.
:::

:::table{#tbl:t1 .small}
Benchmark table caption.

| Metric | Score |
| :--- | ---: |
| Accuracy | 99.1 |
:::

# Methods

## Data preparation {#sec:methods}

Details here.
`;
  const suppMd = `---
title: Supporting Information
---

# Supplementary Figures

:::figure{#fig:s1 component=supp-plot dataset=s1}
Supplementary interactive view referencing main [@fig:main1].
:::
`;

  const reg = createRegistry();
  scanDocumentLabels(mainMd, "main", reg);
  scanDocumentLabels(suppMd, "supplement", reg);

  const mainDoc = await compileMarkdown(mainMd, {
    page: "main",
    registry: reg,
    bib,
    citationStyle: "numeric",
    assetPrefix: "",
  });
  const suppDoc = await compileMarkdown(suppMd, {
    page: "supplement",
    registry: reg,
    bib,
    citationStyle: "numeric",
    assetPrefix: "../",
  });

  // Consecutive citation range collapsing 1–3
  assert.match(mainDoc.bodyHtml, /<a class="pp-cite" href="#ref-a2020">1<\/a>–<a class="pp-cite" href="#ref-c2022">3<\/a>/);
  // Cross-references within main and into supplement
  assert.match(mainDoc.bodyHtml, /<a class="pp-xref" href="#fig-main1">Figure 1<\/a>/);
  assert.match(mainDoc.bodyHtml, /<a class="pp-xref" href="#tbl-t1">Table 1<\/a>/);
  assert.match(mainDoc.bodyHtml, /<a class="pp-xref" href="#sec-methods">Section 2\.1<\/a>/);
  assert.match(mainDoc.bodyHtml, /<a class="pp-xref" href="supplement\/#fig-s1">Fig\. S1<\/a>/);
  // Explicit {#sec:methods} heading ID matches between TOC and rendered heading
  const methodsToc = mainDoc.toc.find((t) => t.id === "methods");
  assert.equal(methodsToc?.children[0]?.id, "sec-methods");
  assert.match(mainDoc.bodyHtml, /<h2 id="sec-methods" data-secnum="2\.1">Data preparation<\/h2>/);
  // Cross-reference back from supplement to main
  assert.match(suppDoc.bodyHtml, /<a class="pp-xref" href="\.\.\/#fig-main1">Figure 1<\/a>/);
  // KaTeX pre-rendered HTML
  assert.match(mainDoc.bodyHtml, /class="katex"/);
  // Interactive mount + static fallback + passed option
  assert.match(mainDoc.bodyHtml, /id="pp-mount-1"/);
  assert.match(mainDoc.bodyHtml, /class="pp-static-fallback"/);
  assert.match(mainDoc.bodyHtml, /"alpha":0\.5/);
  // Hanging section numbering (Abstract unnumbered, Introduction = 1)
  assert.match(mainDoc.bodyHtml, /<h1 id="abstract" class="pp-unnumbered">Abstract<\/h1>/);
  assert.match(mainDoc.bodyHtml, /<h1 id="introduction" data-secnum="1">Introduction<\/h1>/);
});

test("buildPaper produces a complete self-contained static bundle and clean LaTeX", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "paperpress-test-"));
  try {
    initPaperProject(tmpDir);
    const res = await buildPaper(tmpDir);

    assert.ok(fs.existsSync(path.join(res.outDir, "index.html")));
    assert.ok(fs.existsSync(path.join(res.outDir, ".nojekyll")));
    assert.ok(fs.existsSync(path.join(res.outDir, "paperpress.css")));
    assert.ok(fs.existsSync(path.join(res.outDir, "tokens.css")));
    assert.ok(fs.existsSync(path.join(res.outDir, "assets", "katex", "katex.min.css")));
    assert.ok(fs.existsSync(path.join(res.outDir, "fonts", "ibm-plex-serif-400.woff2")));
    assert.ok(fs.existsSync(path.join(res.outDir, "figures", "lib", "charts.js")));
    assert.ok(fs.existsSync(path.join(res.outDir, "figures", "lib", "zoom.js")));
    assert.ok(fs.existsSync(path.join(res.outDir, "figures", "starter-scatter", "starter-scatter.js")));

    const html = fs.readFileSync(path.join(res.outDir, "index.html"), "utf8");
    assert.match(html, /An Interactive Scientific Manuscript/);
    assert.match(html, /pp-toc/);

    const tex = renderLatex(res.mainDoc, res.config.bib);
    assert.match(tex, /\\documentclass/);
    assert.match(tex, /\\includegraphics\[width=\\textwidth\]\{figures\/starter\.png\}/);
    assert.match(tex, /\\cite\{example2026\}/);
    assert.match(tex, /\\ref\{fig:starter\}/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
