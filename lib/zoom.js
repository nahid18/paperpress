// zoom.js — Lightweight 1D viewport zoom, pan, and overview scroll track for
// dense multi-track genomic or index-ordered figures in paperpress.

import { createEl, injectStyles, localCoords } from "./charts.js";

export const TRACK_HEIGHT = 6;

injectStyles(
  "pp-zoom-controls",
  `
.pp-zoom-group { display: inline-flex; align-items: center; gap: 3px; }
.pp-zoom-btn {
  font: inherit; font-size: 11.5px; line-height: 1; padding: 3px 8px;
  border: 1px solid var(--line); border-radius: 4px;
  background: var(--paper); color: var(--ink); cursor: pointer;
}
.pp-zoom-btn:hover:not(:disabled) { border-color: var(--ink-muted); background: var(--wash); }
.pp-zoom-btn:disabled { opacity: 0.35; cursor: default; }
`
);

/** Encapsulates a bounded 1D viewing window [lo, hi] over `count` discrete items. */
export class Viewport1D {
  constructor(count, minSpan = 12) {
    this.count = count;
    this.minSpan = Math.min(count, minSpan);
    this.lo = -0.5;
    this.hi = count - 0.5;
  }

  get span() {
    return this.hi - this.lo;
  }

  isZoomed() {
    return this.lo > -0.5 + 1e-6 || this.hi < this.count - 0.5 - 1e-6;
  }

  reset() {
    this.lo = -0.5;
    this.hi = this.count - 0.5;
  }

  setRange(lo, hi) {
    const nextSpan = Math.min(this.count, Math.max(this.minSpan, hi - lo));
    const mid = (lo + hi) / 2;
    this.shiftTo(mid - nextSpan / 2, nextSpan);
  }

  shiftTo(start, span = this.span) {
    const clamped = Math.max(-0.5, Math.min(this.count - 0.5 - span, start));
    this.lo = clamped;
    this.hi = clamped + span;
  }

  zoomAround(factor, anchor = (this.lo + this.hi) / 2) {
    this.setRange(anchor - (anchor - this.lo) * factor, anchor + (this.hi - anchor) * factor);
  }

  pan(delta) {
    this.shiftTo(this.lo + delta, this.span);
  }
}

/** Build a compact (− / + / Reset) zoom toolbar bound to a Viewport1D. */
export function createZoomToolbar(parent, viewport, onChange) {
  const group = createEl("span", { class: "pp-zoom-group", role: "group", "aria-label": "Zoom controls" }, parent);
  const btnOut = createEl("button", { class: "pp-zoom-btn", type: "button", title: "Zoom out" }, group, "−");
  const btnIn = createEl("button", { class: "pp-zoom-btn", type: "button", title: "Zoom in" }, group, "+");
  const btnReset = createEl("button", { class: "pp-zoom-btn", type: "button" }, group, "Reset zoom");

  btnOut.addEventListener("click", () => {
    viewport.zoomAround(2.0);
    onChange();
  });
  btnIn.addEventListener("click", () => {
    viewport.zoomAround(0.5);
    onChange();
  });
  btnReset.addEventListener("click", () => {
    viewport.reset();
    onChange();
  });

  return {
    sync() {
      const zoomed = viewport.isZoomed();
      btnOut.disabled = !zoomed;
      btnReset.disabled = !zoomed;
    },
  };
}

/** Attach Ctrl/⌘+wheel zoom and horizontal-wheel pan without hijacking page scroll. */
export function bindWheelZoom(element, getBox, viewport, onChange) {
  element.addEventListener(
    "wheel",
    (e) => {
      const [px, py] = localCoords(e, element);
      const box = getBox(px, py);
      if (!box) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const anchor = viewport.lo + ((px - box.x) / box.width) * viewport.span;
        const factor = Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.01)));
        viewport.zoomAround(factor, anchor);
        onChange();
      } else if (viewport.isZoomed() && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) {
        e.preventDefault();
        const deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        viewport.pan((deltaPx / box.width) * viewport.span);
        onChange();
      }
    },
    { passive: false }
  );
}

/** Paint a subtle overview scrollbar beneath a zoomed canvas plot. */
export function paintScrollTrack(ctx, x, y, width, viewport, trackColor, thumbColor) {
  if (!viewport.isZoomed()) return;
  ctx.fillStyle = trackColor;
  ctx.fillRect(x, y, width, TRACK_HEIGHT);
  const startX = x + ((viewport.lo + 0.5) / viewport.count) * width;
  const endX = x + ((viewport.hi + 0.5) / viewport.count) * width;
  ctx.fillStyle = thumbColor;
  ctx.fillRect(startX, y, Math.max(6, endX - startX), TRACK_HEIGHT);
}

/** Begin dragging the overview scrollbar if pointer hits the track; returns drag-move handler or null. */
export function startTrackDrag(px, py, x, y, width, viewport, onChange) {
  if (!viewport.isZoomed() || py < y - 5 || py > y + TRACK_HEIGHT + 5 || px < x - 2 || px > x + width + 2) {
    return null;
  }
  const idxAt = (coord) => ((coord - x) / width) * viewport.count - 0.5;
  const hit = idxAt(px);
  if (hit < viewport.lo || hit > viewport.hi) {
    viewport.shiftTo(hit - viewport.span / 2);
    onChange();
  }
  const originLo = viewport.lo;
  const originPx = px;
  return (nextPx) => {
    const delta = ((nextPx - originPx) / width) * viewport.count;
    viewport.shiftTo(originLo + delta);
    onChange();
  };
}
