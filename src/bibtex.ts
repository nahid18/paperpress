export interface BibEntry {
  key: string;
  type: string;
  fields: Record<string, string>;
  authors: string[];
  year: string;
  title: string;
  venue: string;
  volume?: string;
  number?: string;
  pages?: string;
  doi?: string;
  url?: string;
}

/**
 * Lightweight, robust BibTeX parser supporting nested braces, quoted strings,
 * LaTeX accent cleanup, and @article/@inproceedings/@book/@misc/@incollection entries.
 */
export function parseBibTeX(source: string): Map<string, BibEntry> {
  const entries = new Map<string, BibEntry>();
  const len = source.length;
  let i = 0;

  while (i < len) {
    const at = source.indexOf("@", i);
    if (at === -1) break;
    i = at + 1;

    // Read entry type
    const typeStart = i;
    while (i < len && /[A-Za-z]/.test(source[i])) i++;
    const type = source.slice(typeStart, i).toLowerCase();

    while (i < len && /\s/.test(source[i])) i++;
    if (i >= len || (source[i] !== "{" && source[i] !== "(")) continue;
    const openChar = source[i];
    const closeChar = openChar === "{" ? "}" : ")";
    i++;

    if (type === "comment" || type === "preamble" || type === "string") {
      let depth = 1;
      while (i < len && depth > 0) {
        if (source[i] === openChar) depth++;
        else if (source[i] === closeChar) depth--;
        i++;
      }
      continue;
    }

    // Read citation key up to comma
    const keyStart = i;
    while (i < len && source[i] !== "," && source[i] !== closeChar) i++;
    const key = source.slice(keyStart, i).trim();
    if (source[i] === ",") i++;

    const fields: Record<string, string> = {};
    while (i < len) {
      while (i < len && /[\s,]/.test(source[i])) i++;
      if (i >= len || source[i] === closeChar) {
        i++;
        break;
      }

      // Field name
      const nameStart = i;
      while (i < len && /[A-Za-z0-9_-]/.test(source[i])) i++;
      const fieldName = source.slice(nameStart, i).toLowerCase();
      while (i < len && /\s/.test(source[i])) i++;
      if (source[i] !== "=") {
        // Skip malformed chunk until next comma or closing delimiter
        while (i < len && source[i] !== "," && source[i] !== closeChar) i++;
        continue;
      }
      i++; // skip '='
      while (i < len && /\s/.test(source[i])) i++;

      // Read value (may concatenate with #)
      const parts: string[] = [];
      while (i < len) {
        while (i < len && /\s/.test(source[i])) i++;
        if (source[i] === "{") {
          i++;
          let depth = 1;
          const vStart = i;
          while (i < len && depth > 0) {
            if (source[i] === "{" && source[i - 1] !== "\\") depth++;
            else if (source[i] === "}" && source[i - 1] !== "\\") depth--;
            if (depth > 0) i++;
          }
          parts.push(source.slice(vStart, i));
          i++; // skip closing '}'
        } else if (source[i] === '"') {
          i++;
          const vStart = i;
          while (i < len && !(source[i] === '"' && source[i - 1] !== "\\")) i++;
          parts.push(source.slice(vStart, i));
          i++; // skip closing '"'
        } else {
          const vStart = i;
          while (i < len && !/[,}#\r\n)]/.test(source[i])) i++;
          parts.push(source.slice(vStart, i).trim());
        }
        while (i < len && /\s/.test(source[i])) i++;
        if (source[i] === "#") {
          i++;
          continue;
        }
        break;
      }

      if (fieldName) {
        fields[fieldName] = cleanLatex(parts.join("").replace(/\s+/g, " ").trim());
      }
    }

    if (key) {
      const authors = parseAuthors(fields.author ?? fields.editor ?? "");
      const venue = fields.journal || fields.booktitle || fields.publisher || fields.howpublished || "";
      entries.set(key, {
        key,
        type,
        fields,
        authors,
        year: (fields.year ?? "").replace(/[^0-9a-zA-Z]/g, ""),
        title: fields.title ?? key,
        venue,
        volume: fields.volume,
        number: fields.number,
        pages: fields.pages?.replace(/--/g, "–"),
        doi: fields.doi?.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, ""),
        url: fields.url,
      });
    }
  }

  return entries;
}

function cleanLatex(input: string): string {
  return input
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\_/g, "_")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/\\'(?:{([A-Za-z])}|([A-Za-z]))/g, (_, a, b) => accentAcute(a || b))
    .replace(/\\`(?:{([A-Za-z])}|([A-Za-z]))/g, (_, a, b) => accentGrave(a || b))
    .replace(/\\"(?:{([A-Za-z])}|([A-Za-z]))/g, (_, a, b) => accentUmlaut(a || b))
    .replace(/\\~(?:{([A-Za-z])}|([A-Za-z]))/g, (_, a, b) => accentTilde(a || b))
    .replace(/\\c\{([Cc])\}/g, (_, c) => (c === "C" ? "Ç" : "ç"))
    .replace(/[{}]/g, "");
}

function accentAcute(c: string): string {
  const m: Record<string, string> = { a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" };
  return m[c] ?? c;
}
function accentGrave(c: string): string {
  const m: Record<string, string> = { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" };
  return m[c] ?? c;
}
function accentUmlaut(c: string): string {
  const m: Record<string, string> = { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", E: "Ë", I: "Ï", O: "Ö", U: "Ü" };
  return m[c] ?? c;
}
function accentTilde(c: string): string {
  const m: Record<string, string> = { a: "ã", n: "ñ", o: "õ", A: "Ã", N: "Ñ", O: "Õ" };
  return m[c] ?? c;
}

function parseAuthors(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/\s+and\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Format "Last, First Middle" or "First Middle Last" into "Last FM" (PLOS/compact scientific style) */
export function formatAuthorCompact(author: string): string {
  const trimmed = author.trim();
  if (!trimmed) return "";
  if (trimmed.includes(",")) {
    const [last, rest] = trimmed.split(",").map((s) => s.trim());
    const initials = (rest || "")
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join("");
    return initials ? `${last} ${initials}` : last;
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((w) => w[0].toUpperCase())
    .join("");
  return `${last} ${initials}`;
}

export function formatReferenceHtml(entry: BibEntry): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  let authorStr = "";
  if (entry.authors.length > 0) {
    const maxAuthors = 5;
    const shown = entry.authors.slice(0, maxAuthors).map(formatAuthorCompact);
    authorStr = entry.authors.length > maxAuthors ? `${shown.join(", ")}, et al.` : shown.join(", ");
  }

  const pieces: string[] = [];
  if (authorStr) pieces.push(esc(authorStr));
  if (entry.year) pieces.push(`(${esc(entry.year)})`);
  const titleClean = entry.title.replace(/\.$/, "");
  pieces.push(`${esc(titleClean)}.`);

  if (entry.venue) {
    let venuePart = `<em>${esc(entry.venue)}</em>`;
    if (entry.volume) {
      venuePart += ` ${esc(entry.volume)}`;
      if (entry.pages) venuePart += `: ${esc(entry.pages)}`;
    } else if (entry.pages) {
      venuePart += `, ${esc(entry.pages)}`;
    }
    pieces.push(`${venuePart}.`);
  }

  if (entry.doi) {
    const href = `https://doi.org/${encodeURIComponent(entry.doi).replace(/%2F/g, "/")}`;
    pieces.push(`<a class="press-ref-doi" href="${href}" target="_blank" rel="noopener">doi:${esc(entry.doi)}</a>`);
  } else if (entry.url) {
    pieces.push(`<a class="press-ref-doi" href="${esc(entry.url)}" target="_blank" rel="noopener">${esc(entry.url)}</a>`);
  }

  return pieces.join(" ");
}

export function formatShortAuthorYear(entry: BibEntry): string {
  const first = entry.authors[0];
  if (!first) return entry.key;
  const surname = first.includes(",") ? first.split(",")[0].trim() : first.trim().split(/\s+/).slice(-1)[0];
  if (entry.authors.length === 1) return `${surname}, ${entry.year || "n.d."}`;
  if (entry.authors.length === 2) {
    const second = entry.authors[1];
    const s2 = second.includes(",") ? second.split(",")[0].trim() : second.trim().split(/\s+/).slice(-1)[0];
    return `${surname} & ${s2}, ${entry.year || "n.d."}`;
  }
  return `${surname} et al., ${entry.year || "n.d."}`;
}
