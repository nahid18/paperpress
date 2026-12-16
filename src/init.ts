import fs from "node:fs";
import path from "node:path";

export function initPaperProject(targetDir: string): void {
  const abs = path.resolve(targetDir);
  fs.mkdirSync(path.join(abs, "viz", "starter-scatter", "data"), { recursive: true });
  fs.mkdirSync(path.join(abs, "figures"), { recursive: true });

  fs.writeFileSync(
    path.join(abs, "paperpress.config.yaml"),
    `entry: paper.md
bib: references.bib
theme: editorial
home:
  label: Lab Home
  href: /
out_dir: dist
citation_style: numeric
`,
    "utf8"
  );

  fs.writeFileSync(
    path.join(abs, "references.bib"),
    `@article{example2026,
  author = {Ada Lovelace and Alan Turing},
  title = {Interactive computational manuscripts for reproducible science},
  journal = {Journal of Open Science},
  year = {2026},
  volume = {12},
  pages = {101--118},
  doi = {10.1000/jos.2026.001}
}
`,
    "utf8"
  );

  fs.writeFileSync(
    path.join(abs, "paper.md"),
    `---
title: An Interactive Scientific Manuscript
authors:
  - name: First Author
    affiliation: 1
  - name: Senior Author
    affiliation: 1
    corresponding: true
affiliations:
  - Department of Computational Biology, Example Institute
date: 2026-12-16
correspondence: author@example.org
links:
  - name: Preprint
    url: https://example.org/preprint
citation: "Author F, Author S. 2026. An Interactive Scientific Manuscript."
---

# Abstract

Interactive web-native manuscripts unify narrative prose, mathematical derivations, and directly explorable data visualizations in a single static bundle [@example2026].

# Introduction

Traditional static figures hide individual observations behind overplotted points. Using \`paperpress\`, each figure is a lightweight ES module reading static JSON data alongside an automatic static PNG fallback for print and LaTeX export ([@fig:starter]).

We model the expected response with the logistic growth equation:

$$
y(x) = \\frac{L}{1 + e^{-k(x - x_0)}}
$$

:::figure{#fig:starter component=starter-scatter dataset=sample}
**Interactive starter scatter plot.** Hover any observation to inspect its coordinates or toggle groups with the filter chips.
:::

# Methods

Data are prepared as static JSON under \`viz/starter-scatter/data/sample.json\` and rendered client-side via \`charts.js\`.
`,
    "utf8"
  );

  fs.writeFileSync(
    path.join(abs, "viz", "starter-scatter", "data", "sample.json"),
    JSON.stringify(
      {
        groups: [
          { id: "A", label: "Condition A", color: "#3f7f5f" },
          { id: "B", label: "Condition B", color: "#4c78a8" },
        ],
        points: [
          { id: "S01", group: "A", x: 1.2, y: 2.4 },
          { id: "S02", group: "A", x: 2.1, y: 3.9 },
          { id: "S03", group: "A", x: 3.4, y: 5.1 },
          { id: "S04", group: "A", x: 4.5, y: 6.8 },
          { id: "S05", group: "B", x: 1.5, y: 1.4 },
          { id: "S06", group: "B", x: 2.8, y: 2.3 },
          { id: "S07", group: "B", x: 3.9, y: 3.6 },
          { id: "S08", group: "B", x: 4.8, y: 4.4 },
        ],
      },
      null,
      2
    ),
    "utf8"
  );

  fs.writeFileSync(
    path.join(abs, "viz", "starter-scatter", "starter-scatter.js"),
    `import { createSvg, createEl, scaleLinear, niceTicks, drawAxis, drawGridY, drawSymbol, createTooltip, localCoords, injectStyles } from "../lib/charts.js";

injectStyles("starter-scatter", \`
.ss-dot { cursor: pointer; transition: opacity 120ms; stroke: var(--paper); stroke-width: 1; }
.ss-dot.dim { opacity: 0.14; }
.ss-dot.hot { stroke: var(--ink); stroke-width: 2; }
\`);

export function render(mount, data) {
  mount.innerHTML = "";
  const root = createEl("div", { class: "pp-chart" }, mount);
  const toolbar = createEl("div", { class: "pp-toolbar" }, root);
  const stage = createEl("div", { class: "pp-chart-stage" }, root);
  const tip = createTooltip(root);

  const active = new Set(data.groups.map((g) => g.id));
  const colorOf = Object.fromEntries(data.groups.map((g) => [g.id, g.color]));

  for (const g of data.groups) {
    const btn = createEl("button", { class: "pp-pill", type: "button", "aria-pressed": "true" }, toolbar);
    createEl("span", { class: "pp-swatch", style: \`background:\${g.color}\` }, btn);
    btn.append(g.label);
    btn.addEventListener("click", () => {
      if (active.has(g.id)) active.delete(g.id);
      else active.add(g.id);
      btn.setAttribute("aria-pressed", String(active.has(g.id)));
      draw();
    });
  }

  let width = mount.clientWidth || 640;

  function draw() {
    stage.innerHTML = "";
    const W = Math.max(300, width);
    const H = 260;
    const m = { t: 16, r: 20, b: 42, l: 56 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;

    const el = createSvg("svg", { width: W, height: H, viewBox: \`0 0 \${W} \${H}\` }, stage);
    const g = createSvg("g", { transform: \`translate(\${m.l},\${m.t})\` }, el);
    const sx = scaleLinear([0, 5.5], [0, iw]);
    const sy = scaleLinear([0, 7.5], [ih, 0]);

    drawGridY(g, sy, niceTicks(0, 7.5, 5), [0, iw]);
    const axB = createSvg("g", { transform: \`translate(0,\${ih})\` }, g);
    drawAxis(axB, sx, { orient: "bottom", ticks: niceTicks(0, 5.5, 5), label: "Predictor x" });
    drawAxis(g, sy, { orient: "left", ticks: niceTicks(0, 7.5, 5), label: "Response y" });

    for (const p of data.points) {
      const shown = active.has(p.group);
      const dot = drawSymbol(
        g,
        p.group === "A" ? "circle" : "square",
        sx(p.x),
        sy(p.y),
        5,
        { fill: colorOf[p.group], class: shown ? "ss-dot" : "ss-dot dim" }
      );
      dot.addEventListener("pointerenter", (e) => {
        dot.classList.add("hot");
        const [px, py] = localCoords(e, root);
        tip.show(\`<b>\${p.id}</b> (\${p.group})<br>x = \${p.x}, y = \${p.y}\`, px, py);
      });
      dot.addEventListener("pointerleave", () => {
        dot.classList.remove("hot");
        tip.hide();
      });
    }
  }

  draw();
  return {
    element: root,
    resize(w) {
      if (!w || Math.abs(w - width) < 2) return;
      width = w;
      draw();
    },
    destroy() {
      root.remove();
    },
  };
}
`,
    "utf8"
  );

  console.log(`[paperpress] Initialized new paper project in ${abs}`);
  console.log(`  Next steps:\n    paperpress preview ${targetDir}\n    paperpress build ${targetDir}`);
}
