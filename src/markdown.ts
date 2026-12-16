import yaml from "js-yaml";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import type { Root, Heading, Text, PhrasingContent, Paragraph, Node } from "mdast";
import { BibEntry, formatShortAuthorYear } from "./bibtex.js";

export interface AuthorMeta {
  name: string;
  affiliation?: string | number | Array<string | number>;
  corresponding?: boolean;
  email?: string;
  url?: string;
  photo?: string;
  orcid?: string;
}

export interface PaperLink {
  name: string;
  url: string;
}

export interface Frontmatter {
  title: string;
  subtitle?: string;
  group?: string;
  authors: AuthorMeta[];
  affiliations: Array<{ id: string; text: string }>;
  date?: string;
  updated?: string;
  correspondence?: string;
  version?: { name: string; url?: string };
  links: PaperLink[];
  citation?: string;
  kind?: string;
  visibility?: string;
  url?: string;
  card?: string;
  raw: Record<string, unknown>;
}

export interface TocItem {
  id: string;
  depth: number; // 1, 2, 3
  num: string; // "", "1", "2.1", "2.1.1"
  text: string;
  label: string; // e.g. "2.1 Results" or "Abstract"
  children: TocItem[];
}

export interface FigureSpec {
  id: string; // e.g. "fig-scatter"
  slug: string; // e.g. "scatter"
  rawLabel: string; // e.g. "fig:scatter"
  number: string; // "1" or "S1"
  displayLabel: string; // "Figure 1" or "Fig. S1"
  mountId?: string; // e.g. "press-mount-1"
  component?: string;
  dataset?: string;
  src?: string;
  staticOverride?: string;
  staticFallbackPath: string; // relative path like "figures/scatter.png"
  options: Record<string, string | number | boolean>;
  captionMarkdown: string;
  page: "main" | "supplement";
}

export interface CrossRefTarget {
  rawLabel: string; // "fig:scatter" | "tbl:summary" | "sec:methods"
  id: string; // HTML id, e.g. "fig-scatter"
  label: string; // "Figure 1" | "Table 1" | "Section 2.1"
  page: "main" | "supplement";
  kind: "figure" | "table" | "section";
}

export interface CrossRefRegistry {
  targets: Map<string, CrossRefTarget>;
  citationOrder: string[];
  citationMap: Map<string, number>;
}

export interface CompiledDocument {
  frontmatter: Frontmatter;
  bodyHtml: string;
  toc: TocItem[];
  figures: FigureSpec[];
  usedCitations: string[];
  page: "main" | "supplement";
  rawMarkdown: string;
}

const UNNUMBERED_HEADINGS = new Set([
  "abstract",
  "acknowledgments",
  "acknowledgements",
  "references",
  "supporting information",
  "supplementary information",
  "competing interests",
  "conflict of interest",
  "funding",
]);

export function createRegistry(): CrossRefRegistry {
  return {
    targets: new Map(),
    citationOrder: [],
    citationMap: new Map(),
  };
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

export function parseFrontmatter(markdown: string): { frontmatter: Frontmatter; content: string } {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  let raw: Record<string, unknown> = {};
  let content = markdown;

  if (match) {
    try {
      const parsed = yaml.load(match[1]);
      if (parsed && typeof parsed === "object") {
        raw = parsed as Record<string, unknown>;
      }
    } catch (err) {
      throw new Error(`Invalid YAML frontmatter: ${(err as Error).message}`);
    }
    content = markdown.slice(match[0].length);
  }

  const authors: AuthorMeta[] = [];
  if (Array.isArray(raw.authors)) {
    for (const a of raw.authors) {
      if (typeof a === "string") {
        authors.push({ name: a });
      } else if (a && typeof a === "object" && "name" in a) {
        const obj = a as Record<string, unknown>;
        authors.push({
          name: String(obj.name),
          affiliation: obj.affiliation as AuthorMeta["affiliation"],
          corresponding: Boolean(obj.corresponding),
          email: obj.email ? String(obj.email) : undefined,
          url: obj.url ? String(obj.url) : undefined,
          photo: obj.photo ? String(obj.photo) : undefined,
          orcid: obj.orcid ? String(obj.orcid) : undefined,
        });
      }
    }
  }

  const affiliations: Array<{ id: string; text: string }> = [];
  if (Array.isArray(raw.affiliations)) {
    raw.affiliations.forEach((aff, idx) => {
      if (typeof aff === "string") {
        affiliations.push({ id: String(idx + 1), text: aff });
      } else if (aff && typeof aff === "object") {
        const obj = aff as Record<string, unknown>;
        affiliations.push({
          id: String(obj.id ?? idx + 1),
          text: String(obj.name ?? obj.text ?? ""),
        });
      }
    });
  }

  const links: PaperLink[] = [];
  if (Array.isArray(raw.links)) {
    for (const l of raw.links) {
      if (l && typeof l === "object" && "url" in l) {
        const obj = l as Record<string, unknown>;
        links.push({ name: String(obj.name ?? obj.label ?? obj.url), url: String(obj.url) });
      }
    }
  }

  let version: Frontmatter["version"];
  if (raw.version && typeof raw.version === "object") {
    const v = raw.version as Record<string, unknown>;
    if (v.name) version = { name: String(v.name), url: v.url ? String(v.url) : undefined };
  } else if (typeof raw.version === "string") {
    version = { name: raw.version };
  }

  return {
    frontmatter: {
      title: String(raw.title ?? "Untitled Paper"),
      subtitle: raw.subtitle ? String(raw.subtitle) : undefined,
      group: raw.group ? String(raw.group) : undefined,
      authors,
      affiliations,
      date: raw.date ? formatDate(raw.date) : undefined,
      updated: raw.updated ? formatDate(raw.updated) : undefined,
      correspondence: raw.correspondence ? String(raw.correspondence) : undefined,
      version,
      links,
      citation: raw.citation ? String(raw.citation) : undefined,
      kind: raw.kind ? String(raw.kind) : "paper",
      visibility: raw.visibility ? String(raw.visibility) : "public",
      url: raw.url ? String(raw.url) : undefined,
      card: raw.card ? String(raw.card) : undefined,
      raw,
    },
    content,
  };
}

function formatDate(d: unknown): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d);
}

function extractPlainText(node: Node): string {
  let out = "";
  visit(node, (n: any) => {
    if (n.type === "text" || n.type === "inlineCode") out += n.value;
  });
  return out.trim();
}

function parseValue(v: string): string | number | boolean {
  if (v === "true") return true;
  if (v === "false") return false;
  if (v !== "" && !Number.isNaN(Number(v)) && /^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Restore remark-directive inline textDirective nodes (like ":methods" inside
 * "{#sec:methods}" or "[:slug]") back into literal text and coalesce adjacent text nodes.
 */
function restoreTextDirectives(tree: Root): void {
  visit(tree, (node: any) => {
    if (!Array.isArray(node.children)) return;
    let changed = false;
    const next: any[] = [];
    for (const child of node.children) {
      if (child.type === "textDirective") {
        let literal = `:${child.name}`;
        if (Array.isArray(child.children) && child.children.length > 0) {
          literal += `[${child.children.map((c: any) => extractPlainText(c)).join("")}]`;
        }
        if (child.attributes && Object.keys(child.attributes).length > 0) {
          const pairs = Object.entries(child.attributes).map(([k, v]) => (v ? `${k}=${v}` : k));
          literal += `{${pairs.join(" ")}}`;
        }
        next.push({ type: "text", value: literal });
        changed = true;
      } else {
        next.push(child);
      }
    }
    if (changed) {
      const merged: any[] = [];
      for (const item of next) {
        const prev = merged[merged.length - 1];
        if (item.type === "text" && prev && prev.type === "text") {
          prev.value += item.value;
        } else {
          merged.push(item);
        }
      }
      node.children = merged;
    }
  });
}

/**
 * Pass 1: Scan AST to register section numbers, figure/table numbers,
 * and cross-reference targets across both main text and supplement.
 */
export function scanDocumentLabels(
  markdown: string,
  page: "main" | "supplement",
  registry: CrossRefRegistry
): { figures: FigureSpec[]; toc: TocItem[] } {
  const { content } = parseFrontmatter(markdown);
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .parse(content) as Root;
  restoreTextDirectives(tree);

  const isSupp = page === "supplement";
  const prefix = isSupp ? "S" : "";

  let h1Count = 0;
  let h2Count = 0;
  let h3Count = 0;
  let figCount = 0;
  let tblCount = 0;
  let mountCount = 0;
  const usedIds = new Set<string>();
  const toc: TocItem[] = [];
  const figures: FigureSpec[] = [];

  const uniqueId = (base: string) => {
    let id = base;
    let n = 2;
    while (usedIds.has(id)) {
      id = `${base}-${n++}`;
    }
    usedIds.add(id);
    return id;
  };

  let curH1: TocItem | null = null;
  let curH2: TocItem | null = null;

  for (const node of tree.children as any[]) {
    if (node.type === "heading" && node.depth <= 3) {
      let text = extractPlainText(node);
      let explicitLabel: string | undefined;
      let explicitUnnumbered = false;

      // Support trailing {#sec:slug .unnumbered}
      const attrMatch = text.match(/\s*\{([^}]+)\}\s*$/);
      if (attrMatch) {
        text = text.slice(0, attrMatch.index).trim();
        for (const tok of attrMatch[1].split(/\s+/)) {
          if (tok.startsWith("#")) explicitLabel = tok.slice(1);
          if (tok === ".unnumbered") explicitUnnumbered = true;
        }
      }

      const unnumbered = explicitUnnumbered || UNNUMBERED_HEADINGS.has(text.toLowerCase());
      let num = "";
      if (!unnumbered) {
        if (node.depth === 1) {
          h1Count++;
          h2Count = 0;
          h3Count = 0;
          num = `${prefix}${h1Count}`;
        } else if (node.depth === 2) {
          if (h1Count === 0) h1Count = 1;
          h2Count++;
          h3Count = 0;
          num = `${prefix}${h1Count}.${h2Count}`;
        } else if (node.depth === 3) {
          if (h1Count === 0) h1Count = 1;
          if (h2Count === 0) h2Count = 1;
          h3Count++;
          num = `${prefix}${h1Count}.${h2Count}.${h3Count}`;
        }
      }

      const id = uniqueId(explicitLabel ? explicitLabel.replace(/:/g, "-") : slugify(text));
      const label = num ? `${num} ${text}` : text;
      const item: TocItem = { id, depth: node.depth, num, text, label, children: [] };

      if (node.depth === 1) {
        toc.push(item);
        curH1 = item;
        curH2 = null;
      } else if (node.depth === 2) {
        if (curH1) curH1.children.push(item);
        else toc.push(item);
        curH2 = item;
      } else {
        if (curH2) curH2.children.push(item);
        else if (curH1) curH1.children.push(item);
        else toc.push(item);
      }

      if (explicitLabel) {
        registry.targets.set(explicitLabel, {
          rawLabel: explicitLabel,
          id,
          label: num ? `Section ${num}` : text,
          page,
          kind: "section",
        });
      }
      registry.targets.set(`sec:${id}`, {
        rawLabel: `sec:${id}`,
        id,
        label: num ? `Section ${num}` : text,
        page,
        kind: "section",
      });
    } else if (node.type === "containerDirective" && node.name === "figure") {
      figCount++;
      const attrs: Record<string, string> = node.attributes ?? {};
      const rawId = attrs.id ?? `fig:${prefix.toLowerCase()}${figCount}`;
      const slug = rawId.replace(/^fig:/, "").replace(/^fig-/, "");
      const htmlId = uniqueId(`fig-${slug}`);
      const num = `${prefix}${figCount}`;
      const displayLabel = isSupp ? `Fig. ${num}` : `Figure ${num}`;

      const component = attrs.component;
      const dataset = attrs.dataset;
      const src = attrs.src;
      const staticOverride = attrs.static;
      const staticFallbackPath = staticOverride ?? (src || `figures/${slug}.png`);

      let mountId: string | undefined;
      if (component) {
        mountCount++;
        mountId = `press-mount-${mountCount}`;
      }

      const reserved = new Set(["id", "class", "component", "dataset", "src", "static", "wide", "alt"]);
      const options: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(attrs)) {
        if (!reserved.has(k) && v !== undefined) {
          options[k] = parseValue(v);
        }
      }

      const captionMarkdown = (node.children ?? []).map((c: any) => extractPlainText(c)).join("\n\n");
      const spec: FigureSpec = {
        id: htmlId,
        slug,
        rawLabel: rawId.startsWith("fig:") ? rawId : `fig:${slug}`,
        number: num,
        displayLabel,
        mountId,
        component,
        dataset,
        src,
        staticOverride,
        staticFallbackPath,
        options,
        captionMarkdown,
        page,
      };
      figures.push(spec);

      const target: CrossRefTarget = {
        rawLabel: spec.rawLabel,
        id: htmlId,
        label: displayLabel,
        page,
        kind: "figure",
      };
      registry.targets.set(spec.rawLabel, target);
      registry.targets.set(rawId, target);
      registry.targets.set(`fig:${slug}`, target);
    } else if (node.type === "containerDirective" && node.name === "table") {
      tblCount++;
      const attrs: Record<string, string> = node.attributes ?? {};
      const rawId = attrs.id ?? `tbl:${prefix.toLowerCase()}${tblCount}`;
      const slug = rawId.replace(/^tbl:/, "").replace(/^tbl-/, "");
      const htmlId = uniqueId(`tbl-${slug}`);
      const num = `${prefix}${tblCount}`;
      const displayLabel = isSupp ? `Table ${num}` : `Table ${num}`;

      const target: CrossRefTarget = {
        rawLabel: rawId.startsWith("tbl:") ? rawId : `tbl:${slug}`,
        id: htmlId,
        label: displayLabel,
        page,
        kind: "table",
      };
      registry.targets.set(target.rawLabel, target);
      registry.targets.set(rawId, target);
      registry.targets.set(`tbl:${slug}`, target);
    }
  }

  return { figures, toc };
}

export interface CompileOptions {
  page: "main" | "supplement";
  registry: CrossRefRegistry;
  bib: Map<string, BibEntry>;
  citationStyle: "numeric" | "author-year";
  /** Relative prefix from current page back to site root ("" for main, "../" for supplement) */
  assetPrefix: string;
}

/**
 * Pass 2: Compile Markdown into publication HTML with resolved section numbers,
 * interactive figure mounts + static fallbacks, KaTeX math, citations, and cross-refs.
 */
export async function compileMarkdown(markdown: string, opts: CompileOptions): Promise<CompiledDocument> {
  const { frontmatter, content } = parseFrontmatter(markdown);
  const { figures, toc } = scanDocumentLabels(markdown, opts.page, opts.registry);

  const isSupp = opts.page === "supplement";
  const prefix = isSupp ? "S" : "";
  const pageCitations: string[] = [];

  let h1Count = 0;
  let h2Count = 0;
  let h3Count = 0;
  let figIdx = 0;
  let tblIdx = 0;
  const usedIds = new Set<string>();

  const uniqueId = (base: string) => {
    let id = base;
    let n = 2;
    while (usedIds.has(id)) id = `${base}-${n++}`;
    usedIds.add(id);
    return id;
  };

  const registerCitation = (key: string): number => {
    if (!opts.registry.citationMap.has(key)) {
      opts.registry.citationOrder.push(key);
      opts.registry.citationMap.set(key, opts.registry.citationOrder.length);
    }
    if (!pageCitations.includes(key)) pageCitations.push(key);
    return opts.registry.citationMap.get(key)!;
  };

  const resolveCrossRefHref = (target: CrossRefTarget): string => {
    if (target.page === opts.page) return `#${target.id}`;
    if (opts.page === "main" && target.page === "supplement") return `supplement/#${target.id}`;
    return `../#${target.id}`;
  };

  function remarkRestoreTextDirectivesPlugin() {
    return restoreTextDirectives;
  }

  const renderInlineCaptionHtml = async (nodes: any[]): Promise<string> => {
    const subTree: Root = { type: "root", children: nodes };
    const subProc = unified()
      .use(remarkRestoreTextDirectivesPlugin)
      .use(remarkCitationsPlugin)
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(rehypeKatex, { strict: false })
      .use(rehypeStringify, { allowDangerousHtml: true });
    const hast = await subProc.run(subTree);
    return String(subProc.stringify(hast as any));
  };

  function remarkHeadingsPlugin() {
    return (tree: Root) => {
      visit(tree, "heading", (node: Heading) => {
        if (node.depth >= 4) {
          node.data = {
            ...(node.data ?? {}),
            hProperties: { className: ["press-subhead"] },
          };
          return;
        }

        let explicitLabel: string | undefined;
        let explicitUnnumbered = false;

        // Strip trailing {#id .unnumbered} from last text child
        const lastChild = node.children[node.children.length - 1];
        if (lastChild && lastChild.type === "text") {
          const m = lastChild.value.match(/\s*\{([^}]+)\}\s*$/);
          if (m) {
            lastChild.value = lastChild.value.slice(0, m.index).trimEnd();
            for (const tok of m[1].split(/\s+/)) {
              if (tok.startsWith("#")) explicitLabel = tok.slice(1);
              if (tok === ".unnumbered") explicitUnnumbered = true;
            }
          }
        }

        const text = extractPlainText(node);
        const unnumbered = explicitUnnumbered || UNNUMBERED_HEADINGS.has(text.toLowerCase());
        let num = "";
        if (!unnumbered) {
          if (node.depth === 1) {
            h1Count++;
            h2Count = 0;
            h3Count = 0;
            num = `${prefix}${h1Count}`;
          } else if (node.depth === 2) {
            if (h1Count === 0) h1Count = 1;
            h2Count++;
            h3Count = 0;
            num = `${prefix}${h1Count}.${h2Count}`;
          } else if (node.depth === 3) {
            if (h1Count === 0) h1Count = 1;
            if (h2Count === 0) h2Count = 1;
            h3Count++;
            num = `${prefix}${h1Count}.${h2Count}.${h3Count}`;
          }
        }

        const id = uniqueId(explicitLabel ? explicitLabel.replace(/:/g, "-") : slugify(text));
        const hProps: Record<string, string | string[]> = { id };
        if (num) hProps["data-secnum"] = num;
        else hProps.className = ["press-unnumbered"];

        node.data = { ...(node.data ?? {}), hProperties: hProps };
      });
    };
  }

  function remarkCitationsPlugin() {
    return (tree: Root) => {
      visit(tree, "text", (node: Text, index, parent: any) => {
        if (!parent || typeof index !== "number") return;
        if (parent.type === "code" || parent.type === "inlineCode" || parent.type === "link") return;

        // Match bracketed citations/xrefs [@key1; @key2] or [@fig:slug]
        const regex = /\[(@[A-Za-z0-9_.:-]+(?:\s*;\s*@[A-Za-z0-9_.:-]+)*)\]/g;
        if (!regex.test(node.value)) return;
        regex.lastIndex = 0;

        const out: PhrasingContent[] = [];
        let last = 0;
        let m: RegExpExecArray | null;

        while ((m = regex.exec(node.value)) !== null) {
          if (m.index > last) {
            out.push({ type: "text", value: node.value.slice(last, m.index) });
          }

          const rawKeys = m[1]
            .split(";")
            .map((s) => s.trim().replace(/^@/, ""))
            .filter(Boolean);

          // Check whether these are cross-references (fig:, tbl:, sec:) or bibliographic citations
          const allXrefs = rawKeys.every((k) => opts.registry.targets.has(k));

          if (allXrefs) {
            const links = rawKeys.map((k) => {
              const target = opts.registry.targets.get(k)!;
              const href = resolveCrossRefHref(target);
              return `<a class="press-xref" href="${escapeHtml(href)}">${escapeHtml(target.label)}</a>`;
            });
            out.push({ type: "html", value: links.join(", ") } as any);
          } else if (opts.citationStyle === "author-year") {
            const items = rawKeys.map((k) => {
              registerCitation(k);
              const entry = opts.bib.get(k);
              const label = entry ? formatShortAuthorYear(entry) : k;
              const href = opts.page === "supplement" ? `../#ref-${k}` : `#ref-${k}`;
              return `<a class="press-cite" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
            });
            out.push({ type: "html", value: `(${items.join("; ")})` } as any);
          } else {
            // Numeric citation style with range collapsing (e.g. [1–3, 5])
            const pairs = rawKeys.map((k) => ({ key: k, num: registerCitation(k) }));
            const parts: string[] = [];
            let idx = 0;
            while (idx < pairs.length) {
              let end = idx;
              while (end + 1 < pairs.length && pairs[end + 1].num === pairs[end].num + 1) {
                end++;
              }
              const hrefA = opts.page === "supplement" ? `../#ref-${pairs[idx].key}` : `#ref-${pairs[idx].key}`;
              if (end - idx >= 2) {
                const hrefB = opts.page === "supplement" ? `../#ref-${pairs[end].key}` : `#ref-${pairs[end].key}`;
                parts.push(
                  `<a class="press-cite" href="${escapeHtml(hrefA)}">${pairs[idx].num}</a>–<a class="press-cite" href="${escapeHtml(hrefB)}">${pairs[end].num}</a>`
                );
              } else {
                for (let j = idx; j <= end; j++) {
                  const hrefJ = opts.page === "supplement" ? `../#ref-${pairs[j].key}` : `#ref-${pairs[j].key}`;
                  parts.push(`<a class="press-cite" href="${escapeHtml(hrefJ)}">${pairs[j].num}</a>`);
                }
              }
              idx = end + 1;
            }
            out.push({ type: "html", value: `[${parts.join(", ")}]` } as any);
          }

          last = m.index + m[0].length;
        }

        if (last < node.value.length) {
          out.push({ type: "text", value: node.value.slice(last) });
        }

        parent.children.splice(index, 1, ...out);
        return index + out.length;
      });
    };
  }

  // Transform :::figure, :::table, :::callout directives into structured HTML nodes
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .parse(content) as Root;

  const transformedChildren: any[] = [];
  for (const node of tree.children as any[]) {
    if (node.type === "containerDirective" && node.name === "figure") {
      const spec = figures[figIdx++];
      const attrs: Record<string, string> = node.attributes ?? {};
      const classes = ["press-figure"];
      if (attrs.wide === "true" || attrs.class?.includes("wide")) classes.push("press-figure-wide");
      if (attrs.class) {
        for (const c of attrs.class.split(/\s+/)) {
          if (c && c !== "wide" && !classes.includes(c)) classes.push(c);
        }
      }

      const captionRaw = await renderInlineCaptionHtml(node.children ?? []);
      // Inject Figure label at start of first <p> in caption
      const labelSpan = `<span class="press-figure-label">${escapeHtml(spec.displayLabel)}.</span> `;
      const captionHtml = captionRaw.startsWith("<p>")
        ? `<p>${labelSpan}${captionRaw.slice(3)}`
        : `<p>${labelSpan}</p>${captionRaw}`;

      const fallbackSrc = `${opts.assetPrefix}${spec.staticFallbackPath}`;
      const altText = escapeHtml(attrs.alt ?? spec.displayLabel);

      let innerHtml = "";
      if (spec.component && spec.mountId) {
        const modPrefix = opts.assetPrefix || "./";
        const modUrl = `${modPrefix}figures/${spec.component}/${spec.component}.js`;
        const dataFetch = spec.dataset
          ? `const data = await fetch(${JSON.stringify(`${modPrefix}figures/${spec.component}/data/${spec.dataset}.json`)}).then((r) => { if (!r.ok) throw new Error(r.statusText); return r.json(); });`
          : `const data = undefined;`;
        const optsJson = JSON.stringify(spec.options);

        innerHtml = [
          `<div id="${escapeHtml(spec.mountId)}" class="press-mount" data-component="${escapeHtml(spec.component)}"></div>`,
          `<img class="press-static-fallback" src="${escapeHtml(fallbackSrc)}" alt="${altText}" loading="lazy">`,
          `<figcaption>${captionHtml}</figcaption>`,
          `<script type="module">`,
          `try {`,
          `  const { render } = await import(${JSON.stringify(modUrl)});`,
          `  const mount = document.getElementById(${JSON.stringify(spec.mountId)});`,
          `  ${dataFetch}`,
          `  const inst = await render(mount, data, Object.assign({ mode: "inline" }, ${optsJson}));`,
          `  const fallback = mount.parentElement.querySelector(".press-static-fallback");`,
          `  if (fallback) fallback.style.display = "none";`,
          `  if (inst && typeof inst.resize === "function") {`,
          `    new ResizeObserver(() => inst.resize(mount.clientWidth)).observe(mount);`,
          `  }`,
          `} catch (err) {`,
          `  console.error("[paperpress] Failed to mount ${escapeHtml(spec.component)}:", err);`,
          `}`,
          `</script>`,
        ].join("\n");
      } else {
        const imgSrc = `${opts.assetPrefix}${spec.src ?? spec.staticFallbackPath}`;
        innerHtml = `<img class="press-figure-img" src="${escapeHtml(imgSrc)}" alt="${altText}" loading="lazy"><figcaption>${captionHtml}</figcaption>`;
      }

      transformedChildren.push({
        type: "html",
        value: `<figure id="${escapeHtml(spec.id)}" class="${classes.join(" ")}">\n${innerHtml}\n</figure>`,
      });
    } else if (node.type === "containerDirective" && node.name === "table") {
      tblIdx++;
      const attrs: Record<string, string> = node.attributes ?? {};
      const rawId = attrs.id ?? `tbl:${prefix.toLowerCase()}${tblIdx}`;
      const slug = rawId.replace(/^tbl:/, "").replace(/^tbl-/, "");
      const htmlId = `tbl-${slug}`;
      const displayLabel = `Table ${prefix}${tblIdx}`;
      const isSmall = Boolean(attrs.class?.split(/\s+/).includes("small"));

      const captionNodes: any[] = [];
      const tableNodes: any[] = [];
      for (const child of node.children ?? []) {
        if (child.type === "table") tableNodes.push(child);
        else captionNodes.push(child);
      }

      const capRaw = captionNodes.length > 0 ? await renderInlineCaptionHtml(captionNodes) : "";
      const labelSpan = `<span class="press-table-label">${escapeHtml(displayLabel)}.</span> `;
      const capHtml = capRaw.startsWith("<p>")
        ? `<p>${labelSpan}${capRaw.slice(3)}`
        : `<p>${labelSpan}${capRaw}</p>`;

      const tblHtml = await renderInlineCaptionHtml(tableNodes);
      const cls = isSmall ? "press-table press-small" : "press-table";

      transformedChildren.push({
        type: "html",
        value: `<figure id="${escapeHtml(htmlId)}" class="${cls}">\n<figcaption>${capHtml}</figcaption>\n<div class="press-table-scroll">${tblHtml}</div>\n</figure>`,
      });
    } else if (node.type === "containerDirective" && (node.name === "callout" || node.name === "note")) {
      const attrs: Record<string, string> = node.attributes ?? {};
      const title = attrs.title ? `<p class="press-callout-title">${escapeHtml(attrs.title)}</p>` : "";
      const inner = await renderInlineCaptionHtml(node.children ?? []);
      transformedChildren.push({
        type: "html",
        value: `<aside class="press-callout">${title}${inner}</aside>`,
      });
    } else if (node.type === "table") {
      const tblHtml = await renderInlineCaptionHtml([node]);
      transformedChildren.push({
        type: "html",
        value: `<div class="press-table-scroll">${tblHtml}</div>`,
      });
    } else {
      transformedChildren.push(node);
    }
  }

  tree.children = transformedChildren;

  const processor = unified()
    .use(remarkRestoreTextDirectivesPlugin)
    .use(remarkHeadingsPlugin)
    .use(remarkCitationsPlugin)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeKatex, { strict: false })
    .use(rehypeStringify, { allowDangerousHtml: true });

  const hast = await processor.run(tree);
  const bodyHtml = String(processor.stringify(hast as any));

  return {
    frontmatter,
    bodyHtml,
    toc,
    figures,
    usedCitations: pageCitations,
    page: opts.page,
    rawMarkdown: content,
  };
}
