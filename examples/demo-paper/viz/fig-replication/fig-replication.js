// Figure 3: High-density Canvas replication heatmap backed by Base64 Uint8Array
// + synchronized single-cell coverage profile + keyboard arrow navigation.
import {
  createSvg,
  createEl,
  scaleLinear,
  niceTicks,
  drawAxis,
  drawGridY,
  localCoords,
  decodeBase64Bytes,
  interpolatePalette,
  injectStyles,
} from "../lib/charts.js";

const PALETTE = ["#0c1d10", "#1e4527", "#3f7f5f", "#8ad68a", "#e4f7dc"];

injectStyles(
  "fig-replication",
  `
.fr-fig { outline: none; }
.fr-fig:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; border-radius: 3px; }
.fr-status { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 12px; margin-bottom: 8px; }
.fr-badge { font-family: var(--mono); font-size: 11px; padding: 2px 7px; border-radius: 999px; background: var(--wash); border: 1px solid var(--line); }
.fr-stage { position: relative; }
.fr-stage canvas { position: absolute; image-rendering: pixelated; cursor: crosshair; }
.fr-line { fill: none; stroke: var(--accent); stroke-width: 1.7; }
.fr-area { fill: var(--accent); opacity: 0.14; }
.fr-ori { stroke: #4c78a8; stroke-width: 1.2; stroke-dasharray: 3 2; }
.fr-row-hl { fill: none; stroke: #ffffff; stroke-width: 1.5; pointer-events: none; }
`
);

export function render(mount, data) {
  mount.innerHTML = "";
  const root = createEl("div", { class: "pp-chart fr-fig", tabindex: "0" }, mount);
  const status = createEl("div", { class: "fr-status" }, root);
  const stage = createEl("div", { class: "fr-stage" }, root);

  const matrix = decodeBase64Bytes(data.matrix);
  const { nCells, nBins, minVal, maxVal, spanMb, cells } = data;
  let pinned = Math.floor(nCells * 0.65);
  let hover = null;
  let width = mount.clientWidth || 720;

  const off = document.createElement("canvas");
  off.width = nBins;
  off.height = nCells;
  const octx = off.getContext("2d");
  const img = octx.createImageData(nBins, nCells);
  for (let i = 0; i < matrix.length; i++) {
    const [r, g, b] = interpolatePalette(PALETTE, matrix[i] / 255);
    const p = i * 4;
    img.data[p] = r;
    img.data[p + 1] = g;
    img.data[p + 2] = b;
    img.data[p + 3] = 255;
  }
  octx.putImageData(img, 0, 0);

  const rowValues = (r) => {
    const out = new Float32Array(nBins);
    const offset = r * nBins;
    for (let b = 0; b < nBins; b++) {
      out[b] = minVal + (matrix[offset + b] / 255) * (maxVal - minVal);
    }
    return out;
  };

  function updateStatus(idx) {
    const c = cells[idx];
    const hint = hover != null && hover !== pinned ? "(click to pin)" : "(↑/↓ keys step cells)";
    status.innerHTML =
      `<span class="fr-badge">${c.id}</span>` +
      `<span>Fork distance: <b class="pp-mono">${c.forkMb.toFixed(2)} Mb</b> · PTR: <b class="pp-mono">${c.ptr.toFixed(2)}</b> · ${c.state}</span>` +
      `<span class="pp-hint">${hint}</span>`;
  }

  let profilePath = null;
  let areaPath = null;
  let rowRect = null;
  let geom = null;

  function updateSelected() {
    const idx = hover ?? pinned;
    updateStatus(idx);
    if (!geom || !profilePath) return;
    const { iw, hmH, syProf } = geom;
    rowRect.setAttribute("y", String((idx / nCells) * hmH));
    rowRect.setAttribute("height", String(Math.max(2, hmH / nCells)));

    const vals = rowValues(idx);
    const sx = scaleLinear([0, nBins - 1], [0, iw]);
    const pts = [];
    for (let b = 0; b < nBins; b++) {
      pts.push(`${sx(b).toFixed(1)},${syProf(vals[b]).toFixed(1)}`);
    }
    const lineD = `M${pts.join("L")}`;
    profilePath.setAttribute("d", lineD);
    areaPath.setAttribute("d", `${lineD}L${iw.toFixed(1)},${syProf(0).toFixed(1)}L0,${syProf(0).toFixed(1)}Z`);
  }

  function draw() {
    stage.innerHTML = "";
    const W = Math.max(320, width);
    const m = { t: 18, r: 18, b: 40, l: 54 };
    const hmH = 190;
    const gap = 26;
    const profH = 110;
    const H = m.t + hmH + gap + profH + m.b;
    const iw = W - m.l - m.r;

    const canvas = createEl("canvas", {}, stage);
    canvas.width = iw;
    canvas.height = hmH;
    canvas.style.left = `${m.l}px`;
    canvas.style.top = `${m.t}px`;
    canvas.style.width = `${iw}px`;
    canvas.style.height = `${hmH}px`;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, iw, hmH);

    const el = createSvg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, stage);
    el.style.pointerEvents = "none";

    const gHm = createSvg("g", { transform: `translate(${m.l},${m.t})` }, el);
    createSvg("text", { x: 0, y: -6, class: "pp-panel-head" }, gHm).textContent =
      "Single-cell normalized coverage (140 cells ordered by fork progression)";
    const syHm = scaleLinear([0, nCells], [0, hmH]);
    drawAxis(gHm, syHm, { orient: "left", ticks: [1, 40, 80, 120, 140], label: "Cell rank" });
    createSvg("line", { x1: iw / 2, x2: iw / 2, y1: 0, y2: hmH, class: "fr-ori" }, gHm);
    rowRect = createSvg("rect", { x: 0, y: 0, width: iw, height: 2, class: "fr-row-hl" }, gHm);

    const profY = m.t + hmH + gap;
    const gProf = createSvg("g", { transform: `translate(${m.l},${profY})` }, el);
    createSvg("text", { x: 0, y: -6, class: "pp-panel-head" }, gProf).textContent = "Selected cell log₂ depth profile";
    const sxMb = scaleLinear([-spanMb / 2, spanMb / 2], [0, iw]);
    const syProf = scaleLinear([minVal, maxVal], [profH, 0]);
    drawGridY(gProf, syProf, [-1, -0.5, 0, 0.5, 1], [0, iw]);
    createSvg("line", { x1: sxMb(0), x2: sxMb(0), y1: 0, y2: profH, class: "fr-ori" }, gProf);
    createSvg("text", { x: sxMb(0) + 4, y: 11, fill: "#4c78a8", "font-size": 10, class: "pp-mono" }, gProf).textContent =
      "oriC";

    areaPath = createSvg("path", { class: "fr-area" }, gProf);
    profilePath = createSvg("path", { class: "fr-line" }, gProf);
    drawAxis(createSvg("g", { transform: `translate(0,${profH})` }, gProf), sxMb, {
      orient: "bottom",
      ticks: niceTicks(-1.5, 1.5, 6),
      format: (v) => (v === 0 ? "0" : `${v > 0 ? "+" : ""}${v} Mb`),
      label: "Genomic position relative to oriC",
    });
    drawAxis(gProf, syProf, {
      orient: "left",
      ticks: [-1, 0, 1],
      format: (v) => (v > 0 ? `+${v}` : String(v)),
      label: "log₂ depth",
    });

    geom = { iw, hmH, syProf };

    canvas.addEventListener("pointermove", (e) => {
      const [, py] = localCoords(e, canvas);
      const r = Math.max(0, Math.min(nCells - 1, Math.floor((py / hmH) * nCells)));
      if (r !== hover) {
        hover = r;
        updateSelected();
      }
    });
    canvas.addEventListener("pointerleave", () => {
      hover = null;
      updateSelected();
    });
    canvas.addEventListener("click", (e) => {
      const [, py] = localCoords(e, canvas);
      pinned = Math.max(0, Math.min(nCells - 1, Math.floor((py / hmH) * nCells)));
      hover = null;
      updateSelected();
    });

    updateSelected();
  }

  root.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      pinned = Math.max(0, Math.min(nCells - 1, pinned + (e.key === "ArrowDown" ? 1 : -1)));
      hover = null;
      updateSelected();
    }
  });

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
