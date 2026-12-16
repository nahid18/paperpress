// Supplement Figure S1: Searchable, filterable, sortable SV table with
// inline 95% confidence-interval carriage bars and one-click CSV download.
import { html, tooltip, pointer, style } from "../lib/plotkit.js";

style(
  "fig-sv-table",
  `
.svt-search { font: inherit; font-size: 12px; padding: 4px 9px; border: 1px solid var(--line); border-radius: 4px; background: var(--paper); color: var(--ink); min-width: 180px; }
.svt-btn { font: inherit; font-size: 11.5px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 4px; background: var(--paper); color: var(--ink); cursor: pointer; margin-left: auto; }
.svt-btn:hover { border-color: var(--ink-muted); background: var(--wash); }
.svt-scroll { overflow: auto; max-height: 440px; border: 1px solid var(--line); border-radius: 4px; }
.svt-table { width: 100%; border-collapse: collapse; font-size: 11.5px; font-variant-numeric: tabular-nums; }
.svt-table th { position: sticky; top: 0; background: var(--paper); z-index: 1; text-align: left; font-weight: 600; padding: 6px 7px; border-bottom: 1.5px solid var(--ink-fill); cursor: pointer; white-space: nowrap; }
.svt-table th:hover { color: var(--accent); }
.svt-table td { padding: 5px 7px; border-bottom: 1px solid var(--line); vertical-align: middle; }
.svt-table td.svt-nowrap { white-space: nowrap; }
.svt-table tbody tr:hover { background: var(--wash); }
.svt-bar-wrap { display: inline-flex; align-items: center; gap: 6px; min-width: 118px; }
.svt-bar { position: relative; width: 68px; height: 8px; background: var(--wash); border-radius: 4px; }
.svt-bar-fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--accent); opacity: 0.72; border-radius: 4px; }
.svt-bar-ci { position: absolute; top: 3px; height: 2px; background: var(--ink); }
.svt-tag { display: inline-block; font-family: var(--mono); font-size: 10px; padding: 1px 5px; border-radius: 3px; margin-right: 3px; border: 1px solid var(--line); }
`
);

export function render(mount, data) {
  mount.innerHTML = "";
  const root = html("div", { class: "pk-fig" }, mount);
  const controls = html("div", { class: "pk-controls" }, root);
  const search = html("input", { class: "svt-search", type: "search", placeholder: "Filter locus, class, site…" }, controls);
  const tip = tooltip(root);

  const filters = { defense: false, prophage: false, plasmid: false };
  for (const key of ["defense", "prophage", "plasmid"]) {
    const chip = html("button", { class: "pk-chip", type: "button", "aria-pressed": "false" }, controls, key);
    chip.addEventListener("click", () => {
      filters[key] = !filters[key];
      chip.setAttribute("aria-pressed", String(filters[key]));
      draw();
    });
  }

  const dlBtn = html("button", { class: "svt-btn", type: "button" }, controls, "Download CSV");
  const scroll = html("div", { class: "svt-scroll" }, root);

  let sortKey = "carriage";
  let sortDir = -1;
  let shownRows = [];

  const cols = [
    { key: "group", label: "Group" },
    { key: "locus", label: "Locus" },
    { key: "class", label: "Class" },
    { key: "site", label: "Integration site" },
    { key: "length_kb", label: "Length (kb)", num: true },
    { key: "genes", label: "Genes", num: true },
    { key: "carriage", label: "Carriage (95% CI)", num: true },
    { key: "flags", label: "Flags" },
  ];

  search.addEventListener("input", draw);

  dlBtn.addEventListener("click", () => {
    const keys = ["group", "locus", "class", "site", "length_kb", "genes", "carriage", "lo", "hi", "cells", "defense", "prophage", "plasmid", "notes"];
    const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [keys.join(","), ...shownRows.map((r) => keys.map((k) => escCsv(r[k])).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sv_loci_filtered.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  function draw() {
    const q = search.value.trim().toLowerCase();
    shownRows = data.rows.filter((r) => {
      if (filters.defense && !r.defense) return false;
      if (filters.prophage && !r.prophage) return false;
      if (filters.plasmid && !r.plasmid) return false;
      if (q) {
        const hay = `${r.group} ${r.locus} ${r.class} ${r.site} ${r.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    shownRows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
      return String(av ?? "").localeCompare(String(bv ?? "")) * sortDir;
    });

    scroll.innerHTML = "";
    const table = html("table", { class: "svt-table" }, scroll);
    const thead = html("thead", {}, table);
    const trH = html("tr", {}, thead);
    for (const c of cols) {
      const arrow = sortKey === c.key ? (sortDir > 0 ? " ▲" : " ▼") : "";
      const th = html("th", {}, trH, `${c.label}${arrow}`);
      th.addEventListener("click", () => {
        if (sortKey === c.key) sortDir *= -1;
        else {
          sortKey = c.key;
          sortDir = c.num ? -1 : 1;
        }
        draw();
      });
    }

    const tbody = html("tbody", {}, table);
    for (const r of shownRows) {
      const tr = html("tr", {}, tbody);
      html("td", { class: "pk-mono svt-nowrap" }, tr, r.group);
      html("td", { class: "pk-mono svt-nowrap" }, tr, r.locus);
      html("td", {}, tr, r.class);
      html("td", { class: "pk-mono" }, tr, r.site);
      html("td", { class: "pk-mono" }, tr, r.length_kb.toFixed(1));
      html("td", { class: "pk-mono" }, tr, String(r.genes));

      const tdBar = html("td", {}, tr);
      const wrap = html("span", { class: "svt-bar-wrap" }, tdBar);
      const bar = html("span", { class: "svt-bar" }, wrap);
      html("span", { class: "svt-bar-fill", style: `width:${(r.carriage * 100).toFixed(1)}%` }, bar);
      html(
        "span",
        {
          class: "svt-bar-ci",
          style: `left:${(r.lo * 100).toFixed(1)}%;width:${((r.hi - r.lo) * 100).toFixed(1)}%`,
        },
        bar
      );
      html("span", { class: "pk-mono" }, wrap, `${Math.round(r.carriage * 100)}%`);

      const tdFlags = html("td", {}, tr);
      if (r.defense) html("span", { class: "svt-tag" }, tdFlags, "DEF");
      if (r.prophage) html("span", { class: "svt-tag" }, tdFlags, "PHG");
      if (r.plasmid) html("span", { class: "svt-tag" }, tdFlags, "PLS");

      tr.addEventListener("pointerenter", (e) => {
        const [px, py] = pointer(e, root);
        tip.show(
          `<b>${r.locus}</b> (${r.group}, n=${r.cells} cells)<br>${r.notes}<br>` +
            `<span class="pk-muted">95% CI: ${Math.round(r.lo * 100)}–${Math.round(r.hi * 100)}%</span>`,
          px,
          py
        );
      });
      tr.addEventListener("pointerleave", () => tip.hide());
    }
  }

  draw();
  return {
    element: root,
    resize() {},
    destroy() {
      root.remove();
    },
  };
}
