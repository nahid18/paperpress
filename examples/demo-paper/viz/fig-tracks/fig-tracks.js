// Figure 4: 600 single-cell genomes across 6 phyla on Canvas with zoom.js
// drag-to-zoom, ctrl/cmd+wheel zoom, overview scrollbar, and phylum filtering.
import { createEl, scaleLinear, createTooltip, localCoords, injectStyles } from "../lib/charts.js";
import { Viewport1D, createZoomToolbar, bindWheelZoom, paintScrollTrack, startTrackDrag, TRACK_HEIGHT } from "../lib/zoom.js";

injectStyles(
  "fig-tracks",
  `
.ft-stage { position: relative; touch-action: pan-y; user-select: none; cursor: crosshair; }
.ft-stage canvas { display: block; }
`
);

export function render(mount, data) {
  mount.innerHTML = "";
  const root = createEl("div", { class: "pp-chart" }, mount);
  const toolbar = createEl("div", { class: "pp-toolbar" }, root);
  const stage = createEl("div", { class: "ft-stage" }, root);
  const tip = createTooltip(root);

  const { phyla, genomes } = data;
  const n = genomes.length;
  const viewport = new Viewport1D(n, 12);
  let selectedPhylum = null;
  let dragBrush = null;
  let hoverIdx = null;
  let width = mount.clientWidth || 720;

  const zToolbar = createZoomToolbar(toolbar, viewport, () => draw());

  const chips = [];
  phyla.forEach((p, idx) => {
    const chip = createEl("button", { class: "pp-pill", type: "button", "aria-pressed": "true" }, toolbar);
    createEl("span", { class: "pp-swatch", style: `background:${p.color}` }, chip);
    chip.append(p.name);
    chip.addEventListener("click", () => {
      selectedPhylum = selectedPhylum === idx ? null : idx;
      chips.forEach((c, ci) => c.setAttribute("aria-pressed", String(selectedPhylum === null || selectedPhylum === ci)));
      draw();
    });
    chips.push(chip);
  });

  const m = { t: 14, r: 16, b: 22, l: 86 };
  const tracks = [
    { key: "phylum", label: "Phylum", h: 16, gap: 10 },
    { key: "comp", label: "Completeness", h: 72, gap: 14, min: 35, max: 100, col: 2 },
    { key: "n50", label: "N50 (kb)", h: 72, gap: 14, min: 0, max: 320, col: 3 },
    { key: "genes", label: "Genes", h: 68, gap: 10, min: 0, max: 5200, col: 4 },
  ];

  let curCanvas = null;
  let layout = null;

  function draw() {
    zToolbar.sync();
    const W = Math.max(340, width);
    const iw = W - m.l - m.r;
    let y = m.t;
    const boxes = tracks.map((t) => {
      const box = { ...t, y };
      y += t.h + t.gap;
      return box;
    });
    const barY = y + 2;
    const H = barY + TRACK_HEIGHT + 10;
    layout = { W, H, iw, boxes, barY };

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!curCanvas) {
      curCanvas = createEl("canvas", {}, stage);
      attachEvents(curCanvas);
    }
    curCanvas.width = Math.round(W * dpr);
    curCanvas.height = Math.round(H * dpr);
    curCanvas.style.width = `${W}px`;
    curCanvas.style.height = `${H}px`;

    const ctx = curCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cs = getComputedStyle(document.documentElement);
    const paper = cs.getPropertyValue("--paper").trim() || "#ffffff";
    const ink = cs.getPropertyValue("--ink").trim() || "#161616";
    const muted = cs.getPropertyValue("--ink-muted").trim() || "#525252";
    const line = cs.getPropertyValue("--line").trim() || "#e0e0e0";

    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);

    const sx = (i) => m.l + ((i - viewport.lo) / viewport.span) * iw;
    const barW = Math.max(1.2, iw / viewport.span);
    const iStart = Math.max(0, Math.floor(viewport.lo));
    const iEnd = Math.min(n - 1, Math.ceil(viewport.hi));

    ctx.font = "11px IBM Plex Sans, sans-serif";

    for (const box of boxes) {
      ctx.fillStyle = ink;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(box.label, m.l - 10, box.y + box.h / 2);

      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.strokeRect(m.l + 0.5, box.y + 0.5, iw - 1, box.h - 1);

      if (box.key === "phylum") {
        for (let i = iStart; i <= iEnd; i++) {
          const pi = genomes[i][1];
          ctx.globalAlpha = selectedPhylum === null || selectedPhylum === pi ? 1 : 0.14;
          ctx.fillStyle = phyla[pi].color;
          ctx.fillRect(sx(i - 0.5), box.y + 1, Math.ceil(barW), box.h - 2);
        }
        ctx.globalAlpha = 1;
      } else {
        const sy = scaleLinear([box.min, box.max], [box.y + box.h - 3, box.y + 3]);
        const mid = (box.min + box.max) / 2;
        ctx.beginPath();
        ctx.setLineDash([2, 2]);
        ctx.moveTo(m.l, sy(mid));
        ctx.lineTo(m.l + iw, sy(mid));
        ctx.stroke();
        ctx.setLineDash([]);

        for (let i = iStart; i <= iEnd; i++) {
          const g = genomes[i];
          const pi = g[1];
          const val = Math.min(box.max, g[box.col]);
          ctx.globalAlpha = selectedPhylum === null || selectedPhylum === pi ? 0.85 : 0.1;
          ctx.fillStyle = phyla[pi].color;
          ctx.beginPath();
          ctx.arc(sx(i), sy(val), barW > 4 ? 2.6 : 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    if (hoverIdx !== null && hoverIdx >= iStart && hoverIdx <= iEnd) {
      const hx = sx(hoverIdx);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, boxes[0].y);
      ctx.lineTo(hx, boxes[boxes.length - 1].y + boxes[boxes.length - 1].h);
      ctx.stroke();
    }

    if (dragBrush) {
      const xA = Math.min(dragBrush.x0, dragBrush.x1);
      const xB = Math.max(dragBrush.x0, dragBrush.x1);
      ctx.fillStyle = "rgba(63, 127, 95, 0.18)";
      ctx.strokeStyle = "#3f7f5f";
      ctx.lineWidth = 1;
      const totalH = boxes[boxes.length - 1].y + boxes[boxes.length - 1].h - boxes[0].y;
      ctx.fillRect(xA, boxes[0].y, xB - xA, totalH);
      ctx.strokeRect(xA, boxes[0].y, xB - xA, totalH);
    }

    paintScrollTrack(ctx, m.l, barY, iw, viewport, line, muted);
  }

  function attachEvents(canvas) {
    bindWheelZoom(
      canvas,
      (px, py) => {
        if (!layout || px < m.l || px > m.l + layout.iw || py < m.t || py > layout.barY) return null;
        return { x: m.l, width: layout.iw };
      },
      viewport,
      () => draw()
    );

    let activeTrackDrag = null;

    canvas.addEventListener("pointerdown", (e) => {
      if (!layout) return;
      const [px, py] = localCoords(e, canvas);
      const td = startTrackDrag(px, py, m.l, layout.barY, layout.iw, viewport, () => draw());
      if (td) {
        activeTrackDrag = td;
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (px >= m.l && px <= m.l + layout.iw && py >= m.t && py < layout.barY) {
        dragBrush = { x0: px, x1: px };
        canvas.setPointerCapture(e.pointerId);
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!layout) return;
      const [px, py] = localCoords(e, canvas);
      if (activeTrackDrag) {
        activeTrackDrag(px);
        return;
      }
      if (dragBrush) {
        dragBrush.x1 = Math.max(m.l, Math.min(m.l + layout.iw, px));
        draw();
        return;
      }
      if (px >= m.l && px <= m.l + layout.iw && py >= m.t && py < layout.barY) {
        const idx = Math.max(0, Math.min(n - 1, Math.round(viewport.lo + ((px - m.l) / layout.iw) * viewport.span)));
        hoverIdx = idx;
        const g = genomes[idx];
        const ph = phyla[g[1]];
        const [rx, ry] = localCoords(e, root);
        tip.show(
          `<b>${g[0]}</b> · <span style="color:${ph.color}">${ph.name}</span><br>` +
            `Completeness: <b>${g[2]}%</b> · N50: <b>${g[3]} kb</b><br>` +
            `Genes: <b>${g[4].toLocaleString()}</b> · ${g[5] ? "Putative novel species" : "Known GTDB species"}`,
          rx,
          ry
        );
        draw();
      } else {
        hoverIdx = null;
        tip.hide();
        draw();
      }
    });

    canvas.addEventListener("pointerup", () => {
      if (activeTrackDrag) {
        activeTrackDrag = null;
        return;
      }
      if (dragBrush && layout) {
        if (Math.abs(dragBrush.x1 - dragBrush.x0) > 8) {
          const xA = Math.min(dragBrush.x0, dragBrush.x1);
          const xB = Math.max(dragBrush.x0, dragBrush.x1);
          const a = viewport.lo + ((xA - m.l) / layout.iw) * viewport.span;
          const b = viewport.lo + ((xB - m.l) / layout.iw) * viewport.span;
          viewport.setRange(a, b);
        }
        dragBrush = null;
        draw();
      }
    });

    canvas.addEventListener("dblclick", () => {
      viewport.reset();
      draw();
    });
    canvas.addEventListener("pointerleave", () => {
      hoverIdx = null;
      tip.hide();
      draw();
    });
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
