# paperpress

A lightweight, static-site scientific paper engine inspired by direct-perception web publishing (`press` / Holotype / Srivatsan Lab). Write your manuscript once in Markdown with BibTeX and KaTeX, pair it with zero-framework vanilla ES-module interactive figures, and publish:

- **Self-contained static web bundle (`dist/`)** ready for GitHub Pages (`.nojekyll`, self-hosted IBM Plex `.woff2` fonts, vendored KaTeX, zero backend).
- **Automatic 2× DPI static PNG fallbacks (`paperpress figures`)** rendered via headless Chrome/Edge for print and offline graceful degradation.
- **Publication PDF (`paperpress pdf`)** using `@media print` to hide navigation chrome and swap live interactive mounts for crisp static PNGs.
- **Submission-ready LaTeX (`paperpress tex`)** referencing the same static PNGs via `\includegraphics` and `\cite`.

---

## Quick start

```bash
npm install
npm run build
npm test

# Generate the demo paper's static JSON payloads and build everything
node examples/demo-paper/prep_data.mjs
node bin/paperpress.js build examples/demo-paper
node bin/paperpress.js figures examples/demo-paper   # 2× DPI static PNG fallbacks
node bin/paperpress.js pdf examples/demo-paper       # Publication PDF
node bin/paperpress.js tex examples/demo-paper       # LaTeX source
node bin/paperpress.js preview examples/demo-paper   # Live reload on http://127.0.0.1:8000
```

Scaffold a brand-new paper anywhere:

```bash
node bin/paperpress.js init my-paper
node bin/paperpress.js preview my-paper
```

---

## Authoring syntax

### Configuration (`paperpress.config.yaml`)

```yaml
entry: paper.md
supplement: supplement.md   # Optional; generates supplement/index.html + rail toggle
bib: references.bib
theme: editorial            # Built-in: "editorial" | "slate", or path to custom theme dir
home:
  label: Lab Home
  href: /
out_dir: dist
citation_style: numeric     # "numeric" (default, collapses [1–3]) or "author-year"
```

### Interactive figures (`:::figure`)

```markdown
:::figure{#fig:purity component=fig-purity dataset=purity}
**Single-cell purity.** Caption text with inline math $1 - e^{-\lambda}$ and citations [@zheng2022].
:::
```

- Components live in `viz/<component>/<component>.js` and export a single `render(mount, data, opts)` function returning `{ element, resize?(width), destroy?() }`.
- Data lives in `viz/<component>/data/<dataset>.json`.
- Built-in zero-dependency helpers `../lib/plotkit.js` (SVG/HTML helpers, scales, axes, grids, shapes, tooltips, Base64 `Uint8Array` decoder) and `../lib/tipzoom.js` (brush zoom, wheel/pinch zoom, overview scrollbar) are automatically bundled into `dist/figures/lib/`.
- For static figures, pass `src=figures/diagram.svg` instead of `component=...`.
- Cross-reference anywhere (including across main text ↔ supplement) using `[@fig:purity]`, `[@tbl:benchmarks]`, or `[@sec:methods]`.

### Numbered tables (`:::table`)

```markdown
:::table{#tbl:benchmarks .small}
Caption placed cleanly above the table.

| Method | Purity (%) |
| :--- | ---: |
| Capsule PTA | 98.7 |
:::
```

---

## Theming (3-layer CSS)

- `styles/press.css` — pure structural rules referencing **only** CSS custom properties (`var(--ink)`, `var(--paper)`, `var(--measure)`, `var(--figure-measure)`, `var(--accent)`, etc.).
- `themes/<name>/tokens.css` — self-contained theme tokens + self-hosted IBM Plex `.woff2` font declarations (`editorial` and `slate` built in).
- `overrides.css` — optional per-paper tweaks placed in your paper directory.
