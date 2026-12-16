// Figure 3: High-density Canvas replication heatmap backed by Base64 Uint8Array
// + synchronized single-cell coverage profile + keyboard arrow navigation.
import { svg, html, linear, ticks, axis, grid, pointer, decodeU8, sampleRamp, style } from "../lib/plotkit.js";

const RAMP = ["#0c1d10", "#1e4527", "#3f7f5f", "#8ad68a", "#e4f7dc"];

style(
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
  const root = html("div", { class: "pk-fig fr-fig", tabindex: "0" }, mount);
  const status = html("div", { class: "fr-status" }, root);
  const stage = html("div", { class: "fr-stage" }, root);

  const matrix = decodeU8(data.matrix);
  const { nCells, nBins, minVal, maxVal, spanMb, cells } = data;
  let pinned = Math.floor(nCells * 0.65);
  let hover = null;
  let width = mount.clientWidth || 720;

  // Pre-build offscreen bitmap once from Uint8Array
  const off = document.createElement("canvas");
  off.width = nBins;
  off.height = nCells;
  const octx = off.getContext("2d");
  const img = octx.createImageData(nBins, nCells);
  for (let i = 0; i < matrix.length; i++) {
    const [r, g, b] = sampleRamp(RAMP, matrix[i] / 255);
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
      `<span>Fork distance: <b class="pk-mono">${c.forkMb.toFixed(2)} Mb</b> · PTR: <b class="pk-mono">${c.ptr.toFixed(2)}</b> · ${c.state}</span>` +
      `<span class="pk-hint">${hint}</span>`;
  }

  let profilePath = null;
  let areaPath = null;
  let rowRect = null;
  let mGeom = null;

  function updateSelected() {
    const idx = hover ?? pinned;
    updateStatus(idx);
    if (!mGeom || !profilePath) return;
    const { iw, hmH, profY, profH, syProf } = mGeom;
    const yRow = (idx / nCells) * hmH;
    rowRect.setAttribute("y", String(yRow));
    rowRect.setAttribute("height", String(Math.max(2, hmH / nCells)));

    const vals = rowValues(idx);
    const sx = linear(0, nBins - 1, 0, iw);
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

    const canvas = html("canvas", {}, stage);
    canvas.width = iw;
    canvas.height = hmH;
    canvas.style.left = `${m.l}px`;
    canvas.style.top = `${m.t}px`;
    canvas.style.width = `${iw}px`;
    canvas.style.height = `${hmH}px`;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, iw, hmH);

    const el = svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, stage);
    el.style.pointerEvents = "none";

    // Heatmap overlay & y-axis
    const gHm = svg("g", { transform: `translate(${m.l},${m.t})` }, el);
    svg("text", { x: 0, y: -6, class: "pk-panel-title" }, gHm).textContent =
      "Single-cell normalized coverage (140 cells ordered by fork progression)";
    const syHm = linear(0, nCells, 0, hmH);
    axis(gHm, syHm, "left", [1, 40, 80, 120, 140], String, "Cell rank");
    svg("line", { x1: iw / 2, x2: iw / 2, y1: 0, y2: hmH, class: "fr-ori" }, gHm);
    rowRect = svg("rect", { x: 0, y: 0, width: iw, height: 2, class: "fr-row-hl" }, gHm);

    // Profile track below heatmap
    const profY = m.t + hmH + gap;
    const gProf = svg("g", { transform: `translate(${m.l},${profY})` }, el);
    svg("text", { x: 0, y: -6, class: "pk-panel-title" }, gProf).textContent = "Selected cell log₂ depth profile";
    const sxMb = linear(-spanMb / 2, spanMb / 2, 0, iw);
    const syProf = linear(minVal, maxVal, profH, 0);
    grid(gProf, syProf, [-1, -0.5, 0, 0.5, 1], 0, iw);
    svg("line", { x1: sxMb(0), x2: sxMb(0), y1: 0, y2: profH, class: "fr-ori" }, gProf);
    svg("text", { x: sxMb(0) + 4, y: 11, fill: "#4c78a8", "font-size": 10, class: "pk-mono" }, gProf).textContent = "oriC";

    areaPath = svg("path", { class: "fr-area" }, gProf);
    profilePath = svg("path", { class: "fr-line" }, gProf);
    axis(
      svg("g", { transform: `translate(0,${profH})` }, gProf),
      sxMb,
      "bottom",
      ticks(-1.5, 1.5, 6),
      (v) => (v === 0 ? "0" : `${v > 0 ? "+" : ""}${v} Mb`),
      "Genomic position relative to oriC"
    );
    axis(gProf, syProf, "left", [-1, 0, 1], (v) => (v > 0 ? `+${v}` : String(v)), "log₂ depth");

    mGeom = { iw, hmH, profY, profH, syProf };

    canvas.addEventListener("pointermove", (e) => {
      const [, py] = pointer(e, canvas);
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
      const [, py] = pointer(e, canvas);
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
