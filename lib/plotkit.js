// plotkit.js — Minimal zero-dependency SVG/HTML plotting helpers for paperpress.
// Inherits all typography, rules, and colors from the page's press tokens
// (--ink, --ink-muted, --paper, --line, --wash, --accent, --mono, --figure-font).

export const NS = "http://www.w3.org/2000/svg";

/** Inject component CSS once per document. */
export function style(id, css) {
  if (typeof document === "undefined") return;
  if (document.querySelector(`style[data-pk="${id}"]`)) return;
  const el = document.createElement("style");
  el.setAttribute("data-pk", id);
  el.textContent = css;
  document.head.appendChild(el);
}

style(
  "plotkit-base",
  `
.pk-fig { position: relative; font-family: var(--figure-font, var(--sans)); color: var(--ink); font-size: 12px; }
.pk-stage { position: relative; width: 100%; }
.pk-fig svg { display: block; overflow: visible; user-select: none; }
.pk-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
.pk-chip {
  font: inherit; font-size: 11.5px; line-height: 1.2;
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 9px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--paper); color: var(--ink);
  cursor: pointer; transition: opacity 120ms, border-color 120ms, background 120ms;
}
.pk-chip:hover { border-color: var(--ink-muted); }
.pk-chip[aria-pressed="false"] { opacity: 0.42; }
.pk-chip i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
.pk-select {
  font: inherit; font-size: 11.5px; padding: 3px 8px; border-radius: 4px;
  border: 1px solid var(--line); background: var(--paper); color: var(--ink);
}
.pk-hint { font-size: 11px; color: var(--ink-muted); margin-left: auto; }
.pk-muted { color: var(--ink-muted); }
.pk-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.pk-axis line { stroke: var(--ink-muted); stroke-width: 1; shape-rendering: crispEdges; }
.pk-axis text { fill: var(--ink-muted); font-size: 10.5px; font-family: var(--mono); }
.pk-axis .pk-title { fill: var(--ink); font-size: 11.5px; font-family: var(--figure-font, var(--sans)); font-weight: 500; }
.pk-grid line { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2 2; shape-rendering: crispEdges; }
.pk-panel-title { font-size: 12px; font-weight: 600; fill: var(--ink); }
.pk-tip {
  position: absolute; z-index: 40; pointer-events: none;
  background: var(--paper); color: var(--ink);
  border: 1px solid var(--ink-muted); border-radius: 4px;
  padding: 6px 9px; font-size: 11.5px; line-height: 1.45;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.1);
  max-width: 260px; opacity: 0; transition: opacity 90ms ease;
}
.pk-tip.is-open { opacity: 1; }
`
);

/** Create an SVG element with attributes, optionally appending to parent. */
export function svg(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) e.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(e);
  return e;
}

/** Create an HTML element with attributes and optional text content. */
export function html(tag, attrs = {}, parent, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = String(v);
    else if (v != null) e.setAttribute(k, String(v));
  }
  if (text != null) e.textContent = String(text);
  if (parent) parent.appendChild(e);
  return e;
}

/** Linear scale with .invert(), .domain, and .range. */
export function linear(d0, d1, r0, r1) {
  const span = d1 - d0 || 1;
  const f = (v) => r0 + ((v - d0) / span) * (r1 - r0);
  f.invert = (p) => d0 + ((p - r0) / (r1 - r0 || 1)) * span;
  f.domain = [d0, d1];
  f.range = [r0, r1];
  return f;
}

/** Base-10 logarithmic scale with .invert(). */
export function log10(d0, d1, r0, r1) {
  const l = linear(Math.log10(d0), Math.log10(d1), r0, r1);
  const f = (v) => l(Math.log10(Math.max(d0 * 1e-6, v)));
  f.invert = (p) => 10 ** l.invert(p);
  f.domain = [d0, d1];
  f.range = [r0, r1];
  return f;
}

/** Evenly spaced nice ticks over [a, b]. */
export function ticks(a, b, count = 5) {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi === lo) return [lo];
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) {
    out.push(+v.toFixed(10));
  }
  return out;
}

/** Format genomic lengths cleanly (bp / kb / Mb). */
export const fmtBp = (v) =>
  v >= 1e6 ? `${+(v / 1e6).toFixed(v >= 1e7 ? 0 : 2)} Mb` : v >= 1e3 ? `${+(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)} kb` : `${Math.round(v)} bp`;

/** Draw a crisp bottom or left axis with ticks, labels, and optional title. */
export function axis(g, scale, side, values, fmt = String, title) {
  const [r0, r1] = scale.range;
  const a = svg("g", { class: "pk-axis" }, g);
  if (side === "bottom") {
    for (const v of values) {
      const x = scale(v);
      svg("line", { x1: x, x2: x, y1: 0, y2: 4 }, a);
      svg("text", { x, y: 15, "text-anchor": "middle" }, a).textContent = fmt(v);
    }
    svg("line", { x1: r0, x2: r1, y1: 0, y2: 0 }, a);
    if (title) {
      svg("text", { x: (r0 + r1) / 2, y: 33, "text-anchor": "middle", class: "pk-title" }, a).textContent = title;
    }
  } else {
    for (const v of values) {
      const y = scale(v);
      svg("line", { x1: -4, x2: 0, y1: y, y2: y }, a);
      svg("text", { x: -7, y, dy: "0.32em", "text-anchor": "end" }, a).textContent = fmt(v);
    }
    svg("line", { x1: 0, x2: 0, y1: r0, y2: r1 }, a);
    if (title) {
      const t = svg(
        "text",
        { transform: `translate(-44,${(r0 + r1) / 2}) rotate(-90)`, "text-anchor": "middle", class: "pk-title" },
        a
      );
      t.textContent = title;
    }
  }
  return a;
}

/** Recessive horizontal gridlines. */
export function grid(g, scale, values, x0, x1) {
  const a = svg("g", { class: "pk-grid" }, g);
  for (const v of values) svg("line", { x1: x0, x2: x1, y1: scale(v), y2: scale(v) }, a);
  return a;
}

/** Distinct marker shapes so identity never relies on color alone. */
export function marker(shape, x, y, r, attrs, parent) {
  if (shape === "square") {
    const s = r * 1.7;
    return svg("rect", { x: x - s / 2, y: y - s / 2, width: s, height: s, rx: 1, ...attrs }, parent);
  }
  if (shape === "triangle") {
    const h = r * 2.1;
    return svg(
      "path",
      { d: `M${x},${y - h * 0.6}L${x + h * 0.56},${y + h * 0.42}L${x - h * 0.56},${y + h * 0.42}Z`, ...attrs },
      parent
    );
  }
  if (shape === "diamond") {
    const d = r * 1.35;
    return svg("path", { d: `M${x},${y - d}L${x + d},${y}L${x},${y + d}L${x - d},${y}Z`, ...attrs }, parent);
  }
  return svg("circle", { cx: x, cy: y, r, ...attrs }, parent);
}

/** Local pointer coordinates relative to el. */
export function pointer(event, el) {
  const rect = el.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}

/** Floating tooltip bounded within its host container. */
export function tooltip(host) {
  const el = html("div", { class: "pk-tip", role: "tooltip" }, host);
  return {
    show(contentHtml, x, y) {
      el.innerHTML = contentHtml;
      el.classList.add("is-open");
      const hw = host.clientWidth || 640;
      const hh = host.clientHeight || 360;
      const tw = el.offsetWidth || 180;
      const th = el.offsetHeight || 50;
      let left = x + 12;
      if (left + tw > hw - 6) left = Math.max(6, x - tw - 12);
      let top = y - th / 2;
      if (top < 6) top = 6;
      if (top + th > hh - 6) top = Math.max(6, hh - th - 6);
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    },
    hide() {
      el.classList.remove("is-open");
    },
  };
}

/** Decode a Base64-encoded Uint8Array (for compact matrices/heatmaps inside JSON). */
export function decodeU8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Linearly interpolate along a hex color ramp for t in [0, 1]. */
export function sampleRamp(ramp, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(scaled));
  const frac = scaled - i;
  const parse = (hex) => hex.replace("#", "").match(/\w\w/g).map((h) => parseInt(h, 16));
  const a = parse(ramp[i]);
  const b = parse(ramp[i + 1]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}
