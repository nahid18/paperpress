// charts.js — Minimal zero-dependency SVG/HTML plotting kit bundled with paperpress.
// Inherits colors, typography, and spacing tokens from the active paper theme.

export const SVG_NS = "http://www.w3.org/2000/svg";

/** Inject a stylesheet once per document under a unique key. */
export function injectStyles(key, css) {
  if (typeof document === "undefined") return;
  if (document.querySelector(`style[data-pp-style="${key}"]`)) return;
  const tag = document.createElement("style");
  tag.setAttribute("data-pp-style", key);
  tag.textContent = css;
  document.head.appendChild(tag);
}

injectStyles(
  "pp-charts-base",
  `
.pp-chart { position: relative; font-family: var(--figure-font, var(--sans)); color: var(--ink); font-size: 12px; }
.pp-chart-stage { position: relative; width: 100%; }
.pp-chart svg { display: block; overflow: visible; user-select: none; }
.pp-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
.pp-pill {
  font: inherit; font-size: 11.5px; line-height: 1.2;
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 9px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--paper); color: var(--ink);
  cursor: pointer; transition: opacity 120ms, border-color 120ms, background 120ms;
}
.pp-pill:hover { border-color: var(--ink-muted); }
.pp-pill[aria-pressed="false"] { opacity: 0.42; }
.pp-pill .pp-swatch { width: 8px; height: 8px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
.pp-hint { font-size: 11px; color: var(--ink-muted); margin-left: auto; }
.pp-muted { color: var(--ink-muted); }
.pp-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.pp-axis line { stroke: var(--ink-muted); stroke-width: 1; shape-rendering: crispEdges; }
.pp-axis text { fill: var(--ink-muted); font-size: 10.5px; font-family: var(--mono); }
.pp-axis .pp-axis-label { fill: var(--ink); font-size: 11.5px; font-family: var(--figure-font, var(--sans)); font-weight: 500; }
.pp-grid line { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2 2; shape-rendering: crispEdges; }
.pp-panel-head { font-size: 12px; font-weight: 600; fill: var(--ink); }
.pp-tooltip {
  position: absolute; z-index: 40; pointer-events: none;
  background: var(--paper); color: var(--ink);
  border: 1px solid var(--ink-muted); border-radius: 4px;
  padding: 6px 9px; font-size: 11.5px; line-height: 1.45;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.1);
  max-width: 260px; opacity: 0; transition: opacity 90ms ease;
}
.pp-tooltip.is-visible { opacity: 1; }
`
);

/** Create an SVG DOM node with attributes and optional parent append. */
export function createSvg(tag, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

/** Create an HTML DOM node with attributes, optional parent, and optional text. */
export function createEl(tag, attrs = {}, parent, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = String(v);
    else if (v != null) node.setAttribute(k, String(v));
  }
  if (text != null) node.textContent = String(text);
  if (parent) parent.appendChild(node);
  return node;
}

/** Create a linear mapping from domain [d0, d1] to range [r0, r1]. */
export function scaleLinear(domain, range) {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const dSpan = d1 - d0 || 1;
  const rSpan = r1 - r0 || 1;
  const fn = (value) => r0 + ((value - d0) / dSpan) * rSpan;
  fn.invert = (px) => d0 + ((px - r0) / rSpan) * dSpan;
  fn.domain = [d0, d1];
  fn.range = [r0, r1];
  return fn;
}

/** Create a base-10 logarithmic mapping from positive domain [d0, d1] to range [r0, r1]. */
export function scaleLog10(domain, range) {
  const [d0, d1] = domain;
  const inner = scaleLinear([Math.log10(d0), Math.log10(d1)], range);
  const fn = (value) => inner(Math.log10(Math.max(d0 * 1e-6, value)));
  fn.invert = (px) => 10 ** inner.invert(px);
  fn.domain = [d0, d1];
  fn.range = [...range];
  return fn;
}

/** Generate clean human-readable tick marks over [min, max]. */
export function niceTicks(min, max, count = 5) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (hi === lo) return [lo];
  const rough = (hi - lo) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? power;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) {
    ticks.push(+v.toFixed(10));
  }
  return ticks;
}

/** Render a bottom or left SVG axis. */
export function drawAxis(parent, scale, { orient = "bottom", ticks = [], format = String, label = "" } = {}) {
  const [r0, r1] = scale.range;
  const group = createSvg("g", { class: "pp-axis" }, parent);
  if (orient === "bottom") {
    for (const v of ticks) {
      const x = scale(v);
      createSvg("line", { x1: x, x2: x, y1: 0, y2: 4 }, group);
      createSvg("text", { x, y: 15, "text-anchor": "middle" }, group).textContent = format(v);
    }
    createSvg("line", { x1: r0, x2: r1, y1: 0, y2: 0 }, group);
    if (label) {
      createSvg("text", { x: (r0 + r1) / 2, y: 33, "text-anchor": "middle", class: "pp-axis-label" }, group).textContent =
        label;
    }
  } else {
    for (const v of ticks) {
      const y = scale(v);
      createSvg("line", { x1: -4, x2: 0, y1: y, y2: y }, group);
      createSvg("text", { x: -7, y, dy: "0.32em", "text-anchor": "end" }, group).textContent = format(v);
    }
    createSvg("line", { x1: 0, x2: 0, y1: r0, y2: r1 }, group);
    if (label) {
      createSvg(
        "text",
        { transform: `translate(-44,${(r0 + r1) / 2}) rotate(-90)`, "text-anchor": "middle", class: "pp-axis-label" },
        group
      ).textContent = label;
    }
  }
  return group;
}

/** Render subtle horizontal reference gridlines. */
export function drawGridY(parent, scale, ticks, xRange) {
  const [x0, x1] = xRange;
  const group = createSvg("g", { class: "pp-grid" }, parent);
  for (const v of ticks) {
    createSvg("line", { x1: x0, x2: x1, y1: scale(v), y2: scale(v) }, group);
  }
  return group;
}

/** Render distinct point glyphs (circle, square, triangle, diamond) for accessible plots. */
export function drawSymbol(parent, kind, x, y, radius, attrs = {}) {
  if (kind === "square") {
    const s = radius * 1.7;
    return createSvg("rect", { x: x - s / 2, y: y - s / 2, width: s, height: s, rx: 1, ...attrs }, parent);
  }
  if (kind === "triangle") {
    const h = radius * 2.1;
    const d = `M${x},${y - h * 0.6}L${x + h * 0.56},${y + h * 0.42}L${x - h * 0.56},${y + h * 0.42}Z`;
    return createSvg("path", { d, ...attrs }, parent);
  }
  if (kind === "diamond") {
    const d = radius * 1.35;
    return createSvg("path", { d: `M${x},${y - d}L${x + d},${y}L${x},${y + d}L${x - d},${y}Z`, ...attrs }, parent);
  }
  return createSvg("circle", { cx: x, cy: y, r: radius, ...attrs }, parent);
}

/** Compute pointer [x, y] relative to an element's bounding box. */
export function localCoords(event, target) {
  const box = target.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
}

/** Floating tooltip automatically clamped within its host container. */
export function createTooltip(container) {
  const tip = createEl("div", { class: "pp-tooltip", role: "tooltip" }, container);
  return {
    show(htmlContent, x, y) {
      tip.innerHTML = htmlContent;
      tip.classList.add("is-visible");
      const cw = container.clientWidth || 640;
      const ch = container.clientHeight || 360;
      const tw = tip.offsetWidth || 180;
      const th = tip.offsetHeight || 50;
      let left = x + 12;
      if (left + tw > cw - 6) left = Math.max(6, x - tw - 12);
      let top = Math.max(6, Math.min(ch - th - 6, y - th / 2));
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    },
    hide() {
      tip.classList.remove("is-visible");
    },
  };
}

/** Decode a Base64 string into a Uint8Array for compact matrix payloads. */
export function decodeBase64Bytes(b64) {
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Linearly sample an RGB triple [r, g, b] along hex color stops for t in [0, 1]. */
export function interpolatePalette(stops, t) {
  const u = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(u));
  const frac = u - idx;
  const rgb = (hex) => hex.replace("#", "").match(/\w\w/g).map((h) => parseInt(h, 16));
  const c0 = rgb(stops[idx]);
  const c1 = rgb(stops[idx + 1]);
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * frac),
    Math.round(c0[1] + (c1[1] - c0[1]) * frac),
    Math.round(c0[2] + (c1[2] - c0[2]) * frac),
  ];
}

/** Format genomic coordinates cleanly (bp / kb / Mb). */
export function formatBasePairs(bp) {
  if (bp >= 1e6) return `${+(bp / 1e6).toFixed(bp >= 1e7 ? 0 : 2)} Mb`;
  if (bp >= 1e3) return `${+(bp / 1e3).toFixed(bp >= 1e4 ? 0 : 1)} kb`;
  return `${Math.round(bp)} bp`;
}
