// Supplement Figure S1: Searchable, filterable, sortable SV table with
// inline 95% confidence-interval carriage bars and one-click CSV download.
import { createEl, createTooltip, localCoords, injectStyles } from "../lib/charts.js";

injectStyles(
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
  const root = createEl("div", { class: "pp-chart" }, mount);
  const toolbar = createEl("div", { class: "pp-toolbar" }, root);
  const search = createEl("input", { class: "svt-search", type: "search", placeholder: "Filter locus, class, site…" }, toolbar);
  const tip = createTooltip(root);

  const filters = { defense: false, prophage: false, plasmid: false };
  for (const key of ["defense", "prophage", "plasmid"]) {
    const chip = createEl("button", { class: "pp-pill", type: "button", "aria-pressed": "false" }, toolbar, key);
    chip.addEventListener("click", () => {
      filters[key] = !filters[key];
      chip.setAttribute("aria-pressed", String(filters[key]));
      draw();
    });
  }

  const dlBtn = createEl("button", { class: "svt-btn", type: "button" }, toolbar, "Download CSV");
  const scroll = createEl("div", { class: "svt-scroll" }, root);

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
    const table = createEl("table", { class: "svt-table" }, scroll);
    const thead = createEl("thead", {}, table);
    const trH = createEl("tr", {}, thead);
    for (const c of cols) {
      const arrow = sortKey === c.key ? (sortDir > 0 ? " ▲" : " ▼") : "";
      const th = createEl("th", {}, trH, `${c.label}${arrow}`);
      th.addEventListener("click", () => {
        if (sortKey === c.key) sortDir *= -1;
        else {
          sortKey = c.key;
          sortDir = c.num ? -1 : 1;
        }
        draw();
      });
    }

    const tbody = createEl("tbody", {}, table);
    for (const r of shownRows) {
      const tr = createEl("tr", {}, tbody);
      createEl("td", { class: "pp-mono svt-nowrap" }, tr, r.group);
      createEl("td", { class: "pp-mono svt-nowrap" }, tr, r.locus);
      createEl("td", {}, tr, r.class);
      createEl("td", { class: "pp-mono" }, tr, r.site);
      createEl("td", { class: "pp-mono" }, tr, r.length_kb.toFixed(1));
      createEl("td", { class: "pp-mono" }, tr, String(r.genes));

      const tdBar = createEl("td", {}, tr);
      const wrap = createEl("span", { class: "svt-bar-wrap" }, tdBar);
      const bar = createEl("span", { class: "svt-bar" }, wrap);
      createEl("span", { class: "svt-bar-fill", style: `width:${(r.carriage * 100).toFixed(1)}%` }, bar);
      createEl(
        "span",
        {
          class: "svt-bar-ci",
          style: `left:${(r.lo * 100).toFixed(1)}%;width:${((r.hi - r.lo) * 100).toFixed(1)}%`,
        },
        bar
      );
      createEl("span", { class: "pp-mono" }, wrap, `${Math.round(r.carriage * 100)}%`);

      const tdFlags = createEl("td", {}, tr);
      if (r.defense) createEl("span", { class: "svt-tag" }, tdFlags, "DEF");
      if (r.prophage) createEl("span", { class: "svt-tag" }, tdFlags, "PHG");
      if (r.plasmid) createEl("span", { class: "svt-tag" }, tdFlags, "PLS");

      tr.addEventListener("pointerenter", (e) => {
        const [px, py] = localCoords(e, root);
        tip.show(
          `<b>${r.locus}</b> (${r.group}, n=${r.cells} cells)<br>${r.notes}<br>` +
            `<span class="pp-muted">95% CI: ${Math.round(r.lo * 100)}–${Math.round(r.hi * 100)}%</span>`,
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
