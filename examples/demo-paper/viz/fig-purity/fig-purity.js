// Figure 2: Linked two-panel SVG (species purity scatter + Poisson coverage curve).
import {
  createSvg,
  createEl,
  scaleLinear,
  scaleLog10,
  niceTicks,
  drawAxis,
  drawGridY,
  drawSymbol,
  createTooltip,
  localCoords,
  injectStyles,
} from "../lib/charts.js";

injectStyles(
  "fig-purity",
  `
.fp-grid { display: grid; gap: 18px; }
.fp-dot { cursor: pointer; stroke: rgba(22, 22, 22, 0.45); stroke-width: 0.6; transition: opacity 110ms; }
.fp-dot.dim { opacity: 0.1; pointer-events: none; }
.fp-dot.hot { stroke: var(--ink); stroke-width: 2; }
.fp-poisson { fill: none; stroke: var(--ink-muted); stroke-width: 1.5; stroke-dasharray: 4 3; }
.fp-diag { stroke: var(--line); stroke-width: 1; stroke-dasharray: 3 3; }
`
);

export function render(mount, data) {
  mount.innerHTML = "";
  const root = createEl("div", { class: "pp-chart" }, mount);
  const toolbar = createEl("div", { class: "pp-toolbar" }, root);
  const gridBox = createEl("div", { class: "fp-grid" }, root);
  const panelA = createEl("div", { class: "pp-chart-stage" }, gridBox);
  const panelB = createEl("div", { class: "pp-chart-stage" }, gridBox);
  const tip = createTooltip(root);

  const bySp = Object.fromEntries(data.species.map((s) => [s.id, s]));
  const active = new Set(data.species.map((s) => s.id));

  for (const sp of data.species) {
    const chip = createEl("button", { class: "pp-pill", type: "button", "aria-pressed": "true" }, toolbar);
    createEl("span", { class: "pp-swatch", style: `background:${sp.color}` }, chip);
    chip.append(sp.short);
    chip.addEventListener("click", () => {
      if (active.has(sp.id)) {
        if (active.size > 1) active.delete(sp.id);
      } else {
        active.add(sp.id);
      }
      chip.setAttribute("aria-pressed", String(active.has(sp.id)));
      draw();
    });
  }
  createEl("span", { class: "pp-hint" }, toolbar, "Click chips to filter · hover cells to link panels");

  let width = mount.clientWidth || 720;
  const dotMapA = new Map();
  const dotMapB = new Map();

  function highlight(id, on) {
    dotMapA.get(id)?.classList.toggle("hot", on);
    dotMapB.get(id)?.classList.toggle("hot", on);
  }

  function bindTip(el, cell) {
    el.addEventListener("pointerenter", (e) => {
      highlight(cell.id, true);
      const [px, py] = localCoords(e, root);
      const sp = bySp[cell.sp];
      tip.show(
        `<b>${cell.id}</b> · <span style="color:${sp.color}">${sp.name}</span><br>` +
          `Purity: <b>${cell.purity}%</b> · Depth: <b>${cell.depth}×</b><br>` +
          `Covered ≥1×: <b>${cell.covered}%</b> · Gini: ${cell.gini}`,
        px,
        py
      );
    });
    el.addEventListener("pointerleave", () => {
      highlight(cell.id, false);
      tip.hide();
    });
  }

  function draw() {
    dotMapA.clear();
    dotMapB.clear();
    const wide = width >= 600;
    gridBox.style.gridTemplateColumns = wide ? "1fr 1fr" : "1fr";
    const colW = wide ? Math.floor((width - 18) / 2) : width;
    const H = 265;
    const m = { t: 22, r: 16, b: 42, l: 54 };
    const iw = Math.max(180, colW - m.l - m.r);
    const ih = H - m.t - m.b;

    // Panel A
    panelA.innerHTML = "";
    const svgA = createSvg("svg", { width: colW, height: H, viewBox: `0 0 ${colW} ${H}` }, panelA);
    createSvg("text", { x: m.l, y: 14, class: "pp-panel-head" }, svgA).textContent = "A · Species purity (log₁₀ reads)";
    const gA = createSvg("g", { transform: `translate(${m.l},${m.t})` }, svgA);
    const sxA = scaleLog10([10, 5e6], [0, iw]);
    const syA = scaleLog10([10, 5e6], [ih, 0]);
    const logTicks = [10, 1e2, 1e3, 1e4, 1e5, 1e6];
    const fmtPow = (v) => `10${["⁰", "¹", "²", "³", "⁴", "⁵", "⁶"][Math.round(Math.log10(v))] ?? ""}`;

    drawGridY(gA, syA, logTicks, [0, iw]);
    createSvg("line", { x1: 0, y1: ih, x2: iw, y2: 0, class: "fp-diag" }, gA);
    drawAxis(createSvg("g", { transform: `translate(0,${ih})` }, gA), sxA, {
      orient: "bottom",
      ticks: logTicks,
      format: fmtPow,
      label: "E. coli reads",
    });
    drawAxis(gA, syA, {
      orient: "left",
      ticks: logTicks,
      format: fmtPow,
      label: "V. natriegens / B. subtilis reads",
    });

    for (const c of data.cells) {
      const sp = bySp[c.sp];
      const d = drawSymbol(gA, sp.shape, sxA(c.rE), syA(c.rOther), 3.8, {
        fill: sp.color,
        class: active.has(c.sp) ? "fp-dot" : "fp-dot dim",
      });
      dotMapA.set(c.id, d);
      bindTip(d, c);
    }

    // Panel B
    panelB.innerHTML = "";
    const svgB = createSvg("svg", { width: colW, height: H, viewBox: `0 0 ${colW} ${H}` }, panelB);
    createSvg("text", { x: m.l, y: 14, class: "pp-panel-head" }, svgB).textContent =
      "B · Coverage breadth vs. sequencing depth";
    const gB = createSvg("g", { transform: `translate(${m.l},${m.t})` }, svgB);
    const sxB = scaleLog10([0.2, 40], [0, iw]);
    const syB = scaleLinear([0, 102], [ih, 0]);
    const yTicks = niceTicks(0, 100, 5);
    const xTicksB = [0.2, 0.5, 1, 2, 5, 10, 30];

    drawGridY(gB, syB, yTicks, [0, iw]);
    drawAxis(createSvg("g", { transform: `translate(0,${ih})` }, gB), sxB, {
      orient: "bottom",
      ticks: xTicksB,
      format: (v) => `${v}×`,
      label: "Mean sequencing depth",
    });
    drawAxis(gB, syB, {
      orient: "left",
      ticks: yTicks,
      format: (v) => `${v}%`,
      label: "Genome covered (≥1×)",
    });

    const curvePts = [];
    for (let i = 0; i <= 80; i++) {
      const depth = 0.2 * Math.pow(40 / 0.2, i / 80);
      const cov = (1 - Math.exp(-depth)) * 100;
      curvePts.push(`${sxB(depth).toFixed(1)},${syB(cov).toFixed(1)}`);
    }
    createSvg("polyline", { points: curvePts.join(" "), class: "fp-poisson" }, gB);
    const legX = sxB(2.8);
    const legY = syB(22);
    createSvg("line", { x1: legX, x2: legX + 18, y1: legY, y2: legY, class: "fp-poisson" }, gB);
    createSvg("text", { x: legX + 24, y: legY + 3.5, fill: "var(--ink-muted)", "font-size": 10.5 }, gB).textContent =
      "Poisson (1 − e⁻λ)";

    for (const c of data.cells) {
      const sp = bySp[c.sp];
      const d = drawSymbol(gB, sp.shape, sxB(c.depth), syB(c.covered), 3.8, {
        fill: sp.color,
        class: active.has(c.sp) ? "fp-dot" : "fp-dot dim",
      });
      dotMapB.set(c.id, d);
      bindTip(d, c);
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
