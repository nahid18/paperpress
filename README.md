# paperpress

**Live interactive demo paper:** https://nahid18.github.io/paperpress/

A lightweight, clean-room static-site scientific paper engine directly inspired by **`press`**, built by [Trevor Bedford (`@trvrb`)](https://github.com/trvrb) and [Holotype](https://holotype.org/) (documented in [`holotypebio/pinion`](https://github.com/holotypebio/pinion/blob/main/manuscript/README.md)). Write your manuscript once in Markdown with BibTeX and KaTeX, pair it with zero-framework vanilla ES-module interactive figures, and publish:

- **Self-contained static web bundle (`dist/`)** ready for GitHub Pages (`.nojekyll`, self-hosted IBM Plex `.woff2` fonts, vendored KaTeX, zero backend).
- **Automatic 2× DPI static PNG fallbacks (`paperpress figures`)** rendered via headless Chrome/Edge for print and offline graceful degradation.
- **Publication PDF (`paperpress pdf`)** using `@media print` to hide navigation chrome and swap live interactive mounts for crisp static PNGs.
- **Submission-ready LaTeX (`paperpress tex`)** referencing the same static PNGs via `\includegraphics` and `\cite`.

---

## Install once, use across all your papers

You **do not** need to fork `paperpress` for each manuscript. Install `paperpress` once as a CLI tool, and keep each paper in its own small, clean repository containing only that paper's Markdown, bibliography, and figures.

### Global install with `pnpm`

```bash
pnpm add -g github:nahid18/paperpress
```

Or from a local clone:

```bash
git clone https://github.com/nahid18/paperpress.git
cd paperpress
pnpm install
pnpm build
pnpm link --global
```

---

## Creating a new paper (separate repo)

Each paper lives in its own directory/repo with no engine code copied in:

```text
my-paper/
├── paperpress.config.yaml
├── paper.md
├── supplement.md          # optional
├── references.bib
├── overrides.css          # optional per-paper styling
├── figures/               # static SVGs + auto-captured 2× PNG fallbacks
└── viz/                   # interactive ES-module figures & JSON data
```

Scaffold and write with live reload:

```bash
paperpress init my-paper
cd my-paper

paperpress preview .       # Live-reloading server at http://127.0.0.1:8000
paperpress figures .       # Capture 2× DPI static PNG fallbacks via headless Chrome/Edge
paperpress build .         # Build self-contained static site into dist/
paperpress pdf .           # Print publication PDF using static PNG fallbacks
paperpress tex .           # Emit LaTeX (.tex) referencing static PNGs & BibTeX
```

> Open built bundles over HTTP (`paperpress preview .` or `python3 -m http.server -d dist 8099`), not `file://`, because browsers block ES module imports and `fetch()` over `file://`.

---

## Running the included demo paper

```bash
pnpm install
pnpm build
pnpm test

# Generate static JSON datasets and build the demo paper
node examples/demo-paper/prep_data.mjs
node bin/paperpress.js build examples/demo-paper
node bin/paperpress.js figures examples/demo-paper
node bin/paperpress.js pdf examples/demo-paper
node bin/paperpress.js tex examples/demo-paper
node bin/paperpress.js preview examples/demo-paper
```

---

## Deploying any paper to GitHub Pages

Because `paperpress build .` outputs a fully static `dist/` directory (including `.nojekyll`), you can publish any paper repo automatically with GitHub Actions:

```yaml
name: Deploy paper to GitHub Pages

on:
  push:
    branches: [main]

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build-and-deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: pnpm add -g github:nahid18/paperpress
      - run: paperpress build .
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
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

- Components live in `viz/<component>/<component>.js` and export `render(mount, data, opts)` returning `{ element, resize?(width), destroy?() }`.
- Data lives in `viz/<component>/data/<dataset>.json`.
- Zero-dependency helpers `../lib/charts.js` (SVG/HTML helpers, scales, axes, grids, shapes, tooltips, Base64 byte decoder) and `../lib/zoom.js` (`Viewport1D` brush zoom, wheel/pinch zoom, overview scroll track) are automatically bundled into `dist/figures/lib/`.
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

- `styles/paperpress.css` — pure structural rules referencing **only** CSS custom properties (`var(--ink)`, `var(--paper)`, `var(--measure)`, `var(--figure-measure)`, `var(--accent)`, etc.).
- `themes/<name>/tokens.css` — self-contained theme tokens + self-hosted IBM Plex `.woff2` font declarations (`editorial` and `slate` built in).
- `overrides.css` — optional per-paper tweaks placed in your paper directory.

---

## Credits & Inspiration

`paperpress` is an independent, clean-room open-source project (**not affiliated with or endorsed by Holotype**). Its workflow and design aesthetic were directly inspired by **`press`** (currently private at `github:holotypebio/press`), created by **[Trevor Bedford (`@trvrb`)](https://github.com/trvrb)** and **[Holotype](https://holotype.org/)**:

- **Trevor Bedford ([`@trvrb`](https://github.com/trvrb)) & Holotype ([holotype.org](https://holotype.org/) · [github.com/holotypebio](https://github.com/holotypebio))** — creators of the original `press` publishing engine, tokenized direct-perception layout, responsive Contents rail, `:::figure` / `:::table` directive syntax, and single-source web + headless-PNG + PDF + LaTeX workflow, as showcased and documented in [*Next-substitution prediction maps protein fitness landscapes*](https://holotype.org/posts/pinion/) ([`holotypebio/pinion`](https://github.com/holotypebio/pinion) · [`manuscript/README.md`](https://github.com/holotypebio/pinion/blob/main/manuscript/README.md)).
- **Open-source foundations:** [IBM Plex](https://github.com/IBM/plex) fonts via `@fontsource` (SIL Open Font License 1.1), [KaTeX](https://katex.org/) (MIT), and the [unified](https://unifiedjs.com/) / `remark` / `rehype` ecosystem.

---

## License

Released under the [MIT License](LICENSE).

