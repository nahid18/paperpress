// tipzoom.js — Shared zoom, pan, and overview scrollbar helper for dense
// 1D/tree-tip interactive figures. Plain vertical scroll stays with the page;
// ctrl/cmd + wheel (or trackpad pinch) zooms at the cursor; horizontal scroll pans.

import { html, pointer, style } from "./plotkit.js";

export const MIN_SPAN = 12;
export const BAR_H = 6;

export const css = `
.tz-buttons { display: inline-flex; align-items: center; gap: 3px; }
.tz-btn {
  font: inherit; font-size: 11.5px; line-height: 1; padding: 3px 8px;
  border: 1px solid var(--line); border-radius: 4px;
  background: var(--paper); color: var(--ink); cursor: pointer;
}
.tz-btn:hover:not(:disabled) { border-color: var(--ink-muted); background: var(--wash); }
.tz-btn:disabled { opacity: 0.35; cursor: default; }
`;

style("tipzoom", css);

export const full = (n) => [-0.5, n - 0.5];
export const isZoomed = (v, n) => v[0] > -0.5 + 1e-6 || v[1] < n - 0.5 - 1e-6;

function shift(a, span, n) {
  const clamped = Math.max(-0.5, Math.min(n - 0.5 - span, a));
  return [clamped, clamped + span];
}

export function clampView(a, b, n) {
  const span = Math.min(n, Math.max(Math.min(MIN_SPAN, n), b - a));
  const center = (a + b) / 2;
  return shift(center - span / 2, span, n);
}

export function zoomAt(v, n, factor, center = (v[0] + v[1]) / 2) {
  return clampView(center - (center - v[0]) * factor, center + (v[1] - center) * factor, n);
}

export const panBy = (v, n, delta) => shift(v[0] + delta, v[1] - v[0], n);

export function zoomButtons(parent, { zoomIn, zoomOut, reset }) {
  const box = html("span", { class: "tz-buttons", role: "group", "aria-label": "Zoom controls" }, parent);
  const out = html("button", { class: "tz-btn", type: "button", title: "Zoom out" }, box, "−");
  const inn = html("button", { class: "tz-btn", type: "button", title: "Zoom in" }, box, "+");
  const rst = html("button", { class: "tz-btn", type: "button" }, box, "Reset zoom");
  out.addEventListener("click", zoomOut);
  inn.addEventListener("click", zoomIn);
  rst.addEventListener("click", reset);
  return {
    sync(zoomed) {
      out.disabled = !zoomed;
      rst.disabled = !zoomed;
    },
  };
}

export function wheelZoom(el, hit, apply) {
  el.addEventListener(
    "wheel",
    (e) => {
      const [px, py] = pointer(e, el);
      const panel = hit(px, py);
      if (!panel) return;
      const v = panel.view;
      const span = v[1] - v[0];
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const c = v[0] + ((px - panel.x0) / panel.w) * span;
        const factor = Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.01)));
        apply(panel, zoomAt(v, panel.n, factor, c));
      } else if (isZoomed(v, panel.n) && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) {
        e.preventDefault();
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        apply(panel, panBy(v, panel.n, (d / panel.w) * span));
      }
    },
    { passive: false }
  );
}

export function drawBar(ctx, x0, y, w, v, n, trackColor, thumbColor) {
  if (!isZoomed(v, n)) return;
  ctx.fillStyle = trackColor;
  ctx.fillRect(x0, y, w, BAR_H);
  const a = x0 + ((v[0] + 0.5) / n) * w;
  const b = x0 + ((v[1] + 0.5) / n) * w;
  ctx.fillStyle = thumbColor;
  ctx.fillRect(a, y, Math.max(6, b - a), BAR_H);
}

export function barDrag(px, py, x0, y, w, v, n, apply) {
  if (!isZoomed(v, n) || py < y - 5 || py > y + BAR_H + 5 || px < x0 - 2 || px > x0 + w + 2) return null;
  const span = v[1] - v[0];
  const tipAt = (x) => ((x - x0) / w) * n - 0.5;
  let start = v[0];
  const t = tipAt(px);
  if (t < v[0] || t > v[1]) {
    start = shift(t - span / 2, span, n)[0];
    apply(shift(start, span, n));
  }
  const startPx = px;
  return (nextPx) => {
    const dt = ((nextPx - startPx) / w) * n;
    apply(shift(start + dt, span, n));
  };
}
