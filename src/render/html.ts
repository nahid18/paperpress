import { CompiledDocument, Frontmatter, TocItem } from "../markdown.js";
import { BibEntry, formatReferenceHtml } from "../bibtex.js";
import { HomeLink } from "../config.js";
import { getContentsClientScript, getContentsHeadScript } from "./contents.js";

export interface RenderHtmlOptions {
  doc: CompiledDocument;
  mainFrontmatter: Frontmatter;
  bib: Map<string, BibEntry>;
  allCitationKeys: string[];
  hasSupplement: boolean;
  supplementToc?: TocItem[];
  home?: HomeLink;
  assetPrefix: string; // "" for main, "../" for supplement
  hasOverrides: boolean;
  liveReload?: boolean;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderTocItems(items: TocItem[]): string {
  return items
    .map((it) => {
      const sub = it.children.length > 0 ? `<ol>${renderTocItems(it.children)}</ol>` : "";
      return `<li class="press-contents-item" data-depth="${it.depth}"><a class="press-contents-link" href="#${esc(it.id)}" data-label="${esc(it.label)}"><span class="press-contents-num">${esc(it.num)}</span><span class="press-contents-text">${esc(it.text)}</span></a>${sub}</li>`;
    })
    .join("");
}

function renderContentsRail(opts: RenderHtmlOptions, extraTocItems: TocItem[]): string {
  const { doc, hasSupplement, home } = opts;
  const isSupp = doc.page === "supplement";
  const allTopToc = [...doc.toc, ...extraTocItems];

  const homeClass = home ? " press-contents-with-home" : "";
  const homeLink = home ? `<a class="press-contents-home" href="${esc(home.href)}">${esc(home.label)}</a>` : "";
  const chevron = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const pageSwitcher = hasSupplement
    ? `<li class="press-contents-pages"><a class="press-contents-page" href="${isSupp ? "../" : "#top"}"${!isSupp ? ' aria-current="page"' : ""}>Main text</a><a class="press-contents-page" href="${isSupp ? "#top" : "supplement/"}"${isSupp ? ' aria-current="page"' : ""}>Supplement</a></li>`
    : "";

  const topEntry = `<li class="press-contents-item" data-depth="1"><a class="press-contents-link" href="#top" data-label="Top"><span class="press-contents-num"></span><span class="press-contents-text">Top</span></a></li>`;

  const ticks = [
    `<a class="press-contents-tick" href="#top" title="Top"><span class="press-contents-sr">Top</span></a>`,
    ...allTopToc.map(
      (it) =>
        `<a class="press-contents-tick" href="#${esc(it.id)}" title="${esc(it.label)}"><span class="press-contents-sr">${esc(it.label)}</span></a>`
    ),
  ].join("");

  return `<nav id="press-contents" class="press-contents${homeClass}" aria-label="Contents">
<div class="press-contents-bar-row">${homeLink}<button type="button" class="press-contents-bar" aria-controls="press-contents-list" aria-expanded="false" aria-label="Contents"><span class="press-contents-window" aria-hidden="true"><span class="press-contents-reading"><span class="press-contents-bar-num"></span><span class="press-contents-bar-divider"></span><span class="press-contents-bar-title"></span></span><span class="press-contents-open-label">Contents</span></span>${chevron}</button></div>
<div class="press-contents-head">${homeLink}<span class="press-contents-label">Contents</span><button type="button" class="press-contents-toggle" aria-controls="press-contents-list" aria-expanded="false" aria-label="Contents" title="Show contents">${chevron}</button></div>
<div class="press-contents-ticks" aria-hidden="true">${ticks}</div>
<div class="press-contents-panel"><ol id="press-contents-list" class="press-contents-list">${pageSwitcher}${topEntry}${renderTocItems(allTopToc)}</ol></div>
</nav>`;
}

function renderFrontmatter(opts: RenderHtmlOptions): string {
  const { doc, mainFrontmatter } = opts;
  const fm = doc.frontmatter;
  const isSupp = doc.page === "supplement";

  if (isSupp) {
    const title = fm.title && fm.title !== "Untitled Paper" ? fm.title : "Supporting Information";
    return `<header class="press-frontmatter press-frontmatter-supp">
<h1 class="press-title">${esc(title)}</h1>
<p class="press-supp-parent">Supplement to <a href="../">${esc(mainFrontmatter.title)}</a></p>
</header>`;
  }

  const authorsHtml =
    fm.authors.length > 0
      ? `<div class="press-authors">${fm.authors
          .map((a) => {
            const namePart = a.url
              ? `<a class="press-author-link" href="${esc(a.url)}">${esc(a.name)}</a>`
              : esc(a.name);
            const affList = Array.isArray(a.affiliation)
              ? a.affiliation.map(String)
              : a.affiliation !== undefined
                ? [String(a.affiliation)]
                : [];
            const supParts = [...affList];
            if (a.corresponding) supParts.push("*");
            const sup =
              supParts.length > 0
                ? `<sup class="${a.corresponding ? "press-corresponding" : "press-aff-ref"}">${esc(supParts.join(","))}</sup>`
                : "";
            return `<span class="press-author">${namePart}${sup}</span>`;
          })
          .join('<span class="press-author-sep">, </span>')}</div>`
      : "";

  const groupHtml = fm.group ? `<div class="press-group">${esc(fm.group)}</div>` : "";

  const affiliationsHtml =
    fm.affiliations.length > 0
      ? `<ol class="press-affiliations">${fm.affiliations
          .map((aff) => `<li><sup>${esc(aff.id)}</sup> ${esc(aff.text)}</li>`)
          .join("")}</ol>`
      : "";

  const metaBits: string[] = [];
  if (fm.date) {
    const upd = fm.updated ? ` · Updated ${esc(fm.updated)}` : "";
    metaBits.push(`<div class="press-date">${esc(fm.date)}${upd}</div>`);
  }
  if (fm.correspondence) {
    metaBits.push(
      `<div class="press-correspondence">Correspondence: <a href="mailto:${esc(fm.correspondence)}">${esc(fm.correspondence)}</a></div>`
    );
  }
  if (fm.links.length > 0 || fm.version) {
    const linkParts = fm.links.map((l) => `<a class="press-link" href="${esc(l.url)}">${esc(l.name)}</a>`);
    if (fm.version) {
      linkParts.push(
        fm.version.url
          ? `<a class="press-link" href="${esc(fm.version.url)}">${esc(fm.version.name)}</a>`
          : `<span class="press-version">${esc(fm.version.name)}</span>`
      );
    }
    metaBits.push(`<div class="press-links">${linkParts.join('<span class="press-link-sep"> · </span>')}</div>`);
  }
  if (fm.citation) {
    metaBits.push(
      `<div class="press-citation"><span class="press-citation-label">Cite as:</span> ${esc(fm.citation)}</div>`
    );
  }

  return `<header class="press-frontmatter">
<h1 class="press-title">${esc(fm.title)}</h1>
${fm.subtitle ? `<p class="press-subtitle">${esc(fm.subtitle)}</p>` : ""}
${groupHtml}
${authorsHtml}
${affiliationsHtml}
${metaBits.join("\n")}
</header>`;
}

function renderSupplementSummary(supplementToc: TocItem[]): string {
  if (!supplementToc.length) return "";
  const rows = supplementToc
    .map(
      (it, idx) =>
        `<li><a href="supplement/#${esc(it.id)}"><span class="press-supplement-num">${esc(it.num || `S${idx + 1}`)}</span>${esc(it.text)}</a></li>`
    )
    .join("\n");
  return `<section class="press-supplement-summary" aria-label="Supporting Information">
<h2 id="supporting-information" class="press-unnumbered">Supporting Information</h2>
<ul class="press-supplement-list">
${rows}
</ul>
</section>`;
}

function renderReferences(keys: string[], bib: Map<string, BibEntry>): string {
  if (keys.length === 0) return "";
  const items = keys
    .map((key) => {
      const entry = bib.get(key);
      const text = entry
        ? formatReferenceHtml(entry)
        : `<span class="press-ref-missing">Missing BibTeX entry: <code>${esc(key)}</code></span>`;
      return `<li id="ref-${esc(key)}" class="press-reference">${text}</li>`;
    })
    .join("\n");
  return `<section class="press-references" aria-label="References">
<h2 id="references" class="press-unnumbered">References</h2>
<ol class="press-reference-list">
${items}
</ol>
</section>`;
}

export function renderHtmlPage(opts: RenderHtmlOptions): string {
  const { doc, mainFrontmatter, bib, allCitationKeys, hasSupplement, supplementToc, assetPrefix, hasOverrides } = opts;
  const fm = doc.frontmatter;
  const isSupp = doc.page === "supplement";

  const pageTitle = isSupp ? `Supporting Information · ${mainFrontmatter.title}` : fm.title;

  const citationMeta: string[] = [];
  if (!isSupp) {
    citationMeta.push(`<meta name="citation_title" content="${esc(fm.title)}">`);
    for (const a of fm.authors) {
      citationMeta.push(`<meta name="citation_author" content="${esc(a.name)}">`);
    }
    if (fm.date) {
      citationMeta.push(`<meta name="citation_publication_date" content="${esc(fm.date.replace(/-/g, "/"))}">`);
    }
    if (fm.url) {
      citationMeta.push(`<meta property="og:type" content="article">`);
      citationMeta.push(`<meta property="og:title" content="${esc(fm.title)}">`);
      citationMeta.push(`<meta property="og:url" content="${esc(fm.url)}">`);
    }
    if (fm.card) {
      const cardUrl = fm.url ? new URL(fm.card, fm.url.endsWith("/") ? fm.url : `${fm.url}/`).href : fm.card;
      citationMeta.push(`<meta property="og:image" content="${esc(cardUrl)}">`);
      citationMeta.push(`<meta name="twitter:card" content="summary_large_image">`);
    }
  }
  citationMeta.push(`<meta name="press-kind" content="${esc(fm.kind ?? "paper")}">`);
  citationMeta.push(`<meta name="press-visibility" content="${esc(fm.visibility ?? "public")}">`);

  const extraToc: TocItem[] = [];
  const suppSectionHtml = !isSupp && hasSupplement && supplementToc?.length ? renderSupplementSummary(supplementToc) : "";
  if (suppSectionHtml) {
    extraToc.push({
      id: "supporting-information",
      depth: 1,
      num: "",
      text: "Supporting Information",
      label: "Supporting Information",
      children: [],
    });
  }

  const refKeys = isSupp ? [] : allCitationKeys;
  const refsHtml = renderReferences(refKeys, bib);
  if (refsHtml) {
    extraToc.push({
      id: "references",
      depth: 1,
      num: "",
      text: "References",
      label: "References",
      children: [],
    });
  }

  const liveReloadScript = opts.liveReload
    ? `<script>
(function () {
  var es = new EventSource("/__paperpress_events");
  es.onmessage = function (e) {
    if (e.data === "reload") location.reload();
  };
  es.onerror = function () {
    setTimeout(function () { location.reload(); }, 1000);
  };
})();
</script>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' rx='3' fill='%233f7f5f'/><text x='8' y='12' text-anchor='middle' font-family='serif' font-size='11' fill='white'>P</text></svg>">
<title>${esc(pageTitle)}</title>
<script>${getContentsHeadScript()}</script>
${citationMeta.join("\n")}
<link rel="stylesheet" href="${assetPrefix}assets/katex/katex.min.css">
<link rel="stylesheet" href="${assetPrefix}tokens.css">
<link rel="stylesheet" href="${assetPrefix}press.css">
${hasOverrides ? `<link rel="stylesheet" href="${assetPrefix}overrides.css">` : ""}
</head>
<body id="top">
${renderContentsRail(opts, extraToc)}
<article class="press-paper">
${renderFrontmatter(opts)}
${doc.bodyHtml}
${suppSectionHtml}
${refsHtml}
</article>
<script>${getContentsClientScript()}</script>
${liveReloadScript}
</body>
</html>
`;
}
