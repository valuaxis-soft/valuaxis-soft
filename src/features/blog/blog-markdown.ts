/**
 * The small Markdown a blog post is written in: headings, paragraphs, lists,
 * quotes, tables, bold, italics and links. There is no HTML in it: anything
 * else is text. Parsing only; `components/blog-content.tsx` draws the blocks
 * as React elements, so nothing a post says can ever become markup. Pure.
 */

export type BlogInline =
  | { type: "text"; text: string }
  | { type: "bold"; children: BlogInline[] }
  | { type: "italic"; children: BlogInline[] }
  | { type: "link"; href: string; external: boolean; children: BlogInline[] };

export type BlogBlock =
  | { type: "heading"; level: 2 | 3; children: BlogInline[] }
  | { type: "paragraph"; lines: BlogInline[][] }
  | { type: "list"; ordered: boolean; start: number; items: BlogInline[][] }
  | { type: "quote"; lines: BlogInline[][] }
  | { type: "table"; head: BlogInline[][]; rows: BlogInline[][][] };

/** Where a link may go: a web page, an email or a page of the site. Anything else (javascript:, data:) stays as text. */
export function safeLink(raw: string): { href: string; external: boolean } | null {
  const href = raw.trim();
  // A backslash or a control character is read as a slash, or dropped, by browsers: «/\\otro.com» leaves the site.
  if (!href || /[\s\\\u0000-\u001f\u007f]/.test(href)) return null;
  if (/^\/(?!\/)/.test(href)) return { href, external: false };
  try {
    const url = new URL(href);
    if (url.protocol === "mailto:") return { href, external: false };
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname && !url.username && !url.password ? { href: url.href, external: true } : null;
  } catch {
    return null;
  }
}

// Link, bold, italic (*…* or _…_ between words) and a bare web address. Every part is bounded and never crosses a line.
const INLINE = /\[([^\[\]\n]{1,300})\]\(([^()\s]{1,1000}(?:\([^()\s]{0,200}\)[^()\s]{0,200})?)\)|\*\*([^*\n]{1,2000}(?:\*[^*\n]{1,500}\*[^*\n]{0,500})?)\*\*|\*([^*\s](?:[^*\n]{0,1000}[^*\s])?)\*|(?<![\p{L}\p{N}_])_([^_\s](?:[^_\n]{0,1000}[^_\s])?)_(?![\p{L}\p{N}_])|(https?:\/\/[^\s<>()]{1,500}[^\s<>().,;:!?"'»])/u;
const MAX_DEPTH = 4;

export function parseBlogInline(text: string, depth = 0, inLink = false): BlogInline[] {
  const parts: BlogInline[] = [];
  const add = (value: string) => {
    if (!value) return;
    const last = parts.at(-1);
    if (last?.type === "text") last.text += value;
    else parts.push({ type: "text", text: value });
  };
  if (depth >= MAX_DEPTH) {
    add(text);
    return parts;
  }
  let rest = text;
  for (let match = INLINE.exec(rest); match; match = INLINE.exec(rest)) {
    add(rest.slice(0, match.index));
    rest = rest.slice(match.index + match[0].length);
    const [whole, label, target, bold, starred, underscored, address] = match;
    if (label !== undefined) {
      const link = inLink ? null : safeLink(target);
      if (link) parts.push({ type: "link", ...link, children: parseBlogInline(label, depth + 1, true) });
      else add(inLink ? whole : label);
    } else if (bold !== undefined) {
      parts.push({ type: "bold", children: parseBlogInline(bold, depth + 1, inLink) });
    } else if (starred !== undefined || underscored !== undefined) {
      parts.push({ type: "italic", children: parseBlogInline(starred ?? underscored, depth + 1, inLink) });
    } else {
      const link = inLink ? null : safeLink(address);
      if (link) parts.push({ type: "link", ...link, children: [{ type: "text", text: address }] });
      else add(whole);
    }
  }
  add(rest);
  return parts;
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const BULLET = /^\s{0,3}[-*•]\s+(.*)$/;
const NUMBERED = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|(?:\s*:?-{1,}:?\s*\|)+\s*$/;

const cells = (line: string) =>
  line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => parseBlogInline(cell.trim()));

export function parseBlogMarkdown(source: string): BlogBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: BlogBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      // The title of the page is its only H1: the post's own headings start below it.
      blocks.push({ type: "heading", level: heading[1].length <= 2 ? 2 : 3, children: parseBlogInline(heading[2]) });
      index += 1;
      continue;
    }
    if (TABLE_ROW.test(line) && TABLE_RULE.test(lines[index + 1] ?? "")) {
      const head = cells(line);
      const rows: BlogInline[][][] = [];
      index += 2;
      while (index < lines.length && TABLE_ROW.test(lines[index])) {
        const row = cells(lines[index]);
        rows.push(head.map((_, column) => row[column] ?? []));
        index += 1;
      }
      blocks.push({ type: "table", head, rows });
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: BlogInline[][] = [];
      for (let match = QUOTE.exec(line); match; match = QUOTE.exec(lines[index] ?? "")) {
        if (match[1].trim()) quoted.push(parseBlogInline(match[1]));
        index += 1;
      }
      blocks.push({ type: "quote", lines: quoted });
      continue;
    }
    const pattern = BULLET.test(line) ? BULLET : NUMBERED.test(line) ? NUMBERED : null;
    if (pattern) {
      const ordered = pattern === NUMBERED;
      const items: BlogInline[][] = [];
      const start = ordered ? Number(NUMBERED.exec(line)?.[1] ?? 1) : 1;
      for (let match = pattern.exec(line); match; match = pattern.exec(lines[index] ?? "")) {
        items.push(parseBlogInline(match[ordered ? 2 : 1]));
        index += 1;
      }
      blocks.push({ type: "list", ordered, start, items });
      continue;
    }
    const paragraph: BlogInline[][] = [];
    // The first line always goes in, so a line that looks like the start of something else never stalls the loop.
    do {
      paragraph.push(parseBlogInline(lines[index].trim()));
      index += 1;
    } while (
      index < lines.length &&
      lines[index].trim() &&
      !HEADING.test(lines[index]) &&
      !BULLET.test(lines[index]) &&
      !NUMBERED.test(lines[index]) &&
      !QUOTE.test(lines[index]) &&
      !(TABLE_ROW.test(lines[index]) && TABLE_RULE.test(lines[index + 1] ?? ""))
    );
    blocks.push({ type: "paragraph", lines: paragraph });
  }
  return blocks;
}

const inlineText = (parts: readonly BlogInline[]): string =>
  parts.map((part) => (part.type === "text" ? part.text : inlineText(part.children))).join("");

/** The words of a post without its marks: for the search and the reading time. */
export function blogPlainText(source: string): string {
  return parseBlogMarkdown(source)
    .map((block) => {
      if (block.type === "heading") return inlineText(block.children);
      if (block.type === "list") return block.items.map(inlineText).join(" ");
      if (block.type === "table") return [block.head, ...block.rows].map((row) => row.map(inlineText).join(" ")).join(" ");
      return block.lines.map(inlineText).join(" ");
    })
    .join(" ")
    .trim();
}
