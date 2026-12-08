import { webUrl } from "./links";

// A host's "how to play" guide for a game of the month. It is written the way a Discord post
// is (headings, bold, bullets, links), so the same message can go in both places, and is
// rendered here as an email's plain text and HTML.

export type Span = { text: string; bold?: boolean; italic?: boolean; url?: string };

export type Block =
  | { kind: "heading"; spans: Span[] }
  /** Lines that belong together, each starting on its own row. */
  | { kind: "paragraph"; lines: Span[][] }
  /** Bullets, with one level of nesting. */
  | { kind: "list"; items: { nested: boolean; spans: Span[] }[] };

/** The longest guide a host can save. Discord's own limit is 2,000 or 4,000 characters a message. */
export const GUIDE_MAX_LENGTH = 6000;

// Custom emoji, mentions, and channel links only mean something inside Discord.
const DISCORD_ONLY = /<a?:\w+:\d+>|<[@#][!&]?\d+>/g;

// **bold**, *italic*, [label](link), <link>, and bare links.
const INLINE =
  /\*\*(\S(?:.*?\S)??)\*\*|\*(\S(?:.*?\S)??)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|<(https?:\/\/[^\s>]+)>|(https?:\/\/[^\s<>]+)/g;

function spans(text: string, style: Pick<Span, "bold" | "italic"> = {}): Span[] {
  const out: Span[] = [];
  const plain = (s: string) => s && out.push({ ...style, text: s });
  const link = (label: string, href: string) => {
    const url = webUrl(href);
    out.push(url ? { ...style, text: label, url } : { ...style, text: label });
  };
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) out.push(...spans(m[1], { ...style, bold: true }));
    else if (m[2] !== undefined) out.push(...spans(m[2], { ...style, italic: true }));
    else if (m[3] !== undefined) link(m[3], m[4]);
    else if (m[5] !== undefined) link(m[5], m[5]);
    else {
      // A bare link often ends a sentence, and the full stop isn't part of it.
      const href = m[6].replace(/[.,;:!?)]+$/, "");
      link(href, href);
      plain(m[6].slice(href.length));
    }
  }
  plain(text.slice(last));
  return out;
}

export function parseGuide(source: string): Block[] {
  const blocks: Block[] = [];
  // The list or paragraph that the next line may continue. A blank line or a heading ends it.
  let open: Extract<Block, { kind: "list" | "paragraph" }> | undefined;

  for (const raw of source.replace(DISCORD_ONLY, "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    const bullet = line.match(/^(\s*)[-*]\s+(.+)$/);
    if (!line.trim()) {
      open = undefined;
    } else if (heading) {
      blocks.push({ kind: "heading", spans: spans(heading[1]) });
      open = undefined;
    } else if (bullet) {
      if (open?.kind !== "list") blocks.push((open = { kind: "list", items: [] }));
      // A list can't start with a nested bullet.
      open.items.push({ nested: bullet[1].length >= 2 && open.items.length > 0, spans: spans(bullet[2]) });
    } else {
      if (open?.kind !== "paragraph") blocks.push((open = { kind: "paragraph", lines: [] }));
      open.lines.push(spans(line.trim()));
    }
  }
  return blocks;
}

/** A paragraph of plain text, such as an excerpt that isn't written as a guide. */
export function plainParagraph(text: string): Block {
  return { kind: "paragraph", lines: [[{ text }]] };
}

const spanText = (s: Span) => (s.url && s.url !== s.text && webUrl(s.text) !== s.url ? `${s.text} (${s.url})` : s.text);
const lineText = (line: Span[]) => line.map(spanText).join("");

export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "heading") return lineText(b.spans);
      if (b.kind === "paragraph") return b.lines.map(lineText).join("\n");
      return b.items.map((i) => `${i.nested ? "  - " : "- "}${lineText(i.spans)}`).join("\n");
    })
    .join("\n\n");
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function spanHtml(s: Span): string {
  let html = escapeHtml(s.text);
  if (s.italic) html = `<em>${html}</em>`;
  if (s.bold) html = `<strong>${html}</strong>`;
  // Long links would otherwise push a phone's screen sideways.
  if (s.url) html = `<a href="${escapeHtml(s.url)}" style="color:#4f3fa0;word-break:break-word">${html}</a>`;
  return html;
}
const lineHtml = (line: Span[]) => line.map(spanHtml).join("");

/** Email HTML, with every style inline because mail apps drop style sheets. */
export function blocksHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "heading") return `<p style="margin:24px 0 8px;font-size:18px;font-weight:bold;color:#4f3fa0">${lineHtml(b.spans)}</p>`;
      if (b.kind === "paragraph") return `<p style="margin:0 0 12px">${b.lines.map(lineHtml).join("<br>")}</p>`;
      let html = `<ul style="margin:0 0 12px;padding-left:22px">`;
      let nested = false;
      for (const [i, item] of b.items.entries()) {
        if (item.nested && !nested) html += `<ul style="margin:4px 0 0;padding-left:22px">`;
        else if (!item.nested && nested) html += `</ul></li>`;
        else if (i > 0) html += `</li>`;
        nested = item.nested;
        html += `<li style="margin:0 0 4px">${lineHtml(item.spans)}`;
      }
      return html + (nested ? `</li></ul></li></ul>` : `</li></ul>`);
    })
    .join("\n");
}
