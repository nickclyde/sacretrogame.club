import { describe, expect, it } from "vitest";
import { blocksHtml, blocksText, parseGuide } from "./guide";

const POST = `## ⏳ HOW TO PLAY - Chrono Trigger

**📜 Pick a script first.** The SNES and PS1 use Ted Woolsey's translation.

**🛒 Official re-releases**
- **Steam** (Windows): rated Playable on Steam Deck.
- **Phones**: also the DS version, in *short* bursts.
  - iOS: <https://apps.apple.com/app/id479431697>
  - Android: [Play Store](https://play.google.com/store/apps/details?id=chrono)
No Switch version (yet?).`;

describe("parseGuide", () => {
  const blocks = parseGuide(POST);

  it("reads a Discord post as headings, paragraphs, and bullets", () => {
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "paragraph", "list", "paragraph"]);
    expect(blocks[0]).toEqual({ kind: "heading", spans: [{ text: "⏳ HOW TO PLAY - Chrono Trigger" }] });
    expect(blocks[1]).toEqual({
      kind: "paragraph",
      lines: [[{ text: "📜 Pick a script first.", bold: true }, { text: " The SNES and PS1 use Ted Woolsey's translation." }]],
    });
  });

  it("nests indented bullets and reads both kinds of link", () => {
    const list = blocks[3];
    if (list.kind !== "list") throw new Error("not a list");
    expect(list.items.map((i) => i.nested)).toEqual([false, false, true, true]);
    expect(list.items[1].spans).toContainEqual({ text: "short", italic: true });
    expect(list.items[2].spans[1]).toEqual({ text: "https://apps.apple.com/app/id479431697", url: "https://apps.apple.com/app/id479431697" });
    expect(list.items[3].spans[1]).toEqual({ text: "Play Store", url: "https://play.google.com/store/apps/details?id=chrono" });
  });

  it("keeps a sentence's full stop out of a bare link, and leaves stray asterisks alone", () => {
    const [p] = parseGuide("Try https://ctjot.com. It's 2 * 3 * 4 times better.");
    expect(p).toEqual({
      kind: "paragraph",
      lines: [[{ text: "Try " }, { text: "https://ctjot.com", url: "https://ctjot.com/" }, { text: "." }, { text: " It's 2 * 3 * 4 times better." }]],
    });
  });

  it("drops what only works inside Discord, and never links anything but web addresses", () => {
    expect(blocksText(parseGuide("Hi <@123> <:sonic:456> see <#789>"))).toBe("Hi   see");
    const [p] = parseGuide("[click](https://user:pw@evil.example/) and [x](javascript:alert(1))");
    expect(JSON.stringify(p)).not.toContain('"url"');
  });

  it("makes nothing of an empty guide", () => {
    expect(parseGuide(" \n\n ")).toEqual([]);
  });
});

describe("blocksText", () => {
  it("drops the markup and spells out labeled links", () => {
    const text = blocksText(parseGuide(POST));
    expect(text).toContain("⏳ HOW TO PLAY - Chrono Trigger\n\n📜 Pick a script first. The SNES");
    expect(text).toContain("- Phones: also the DS version, in short bursts.\n  - iOS: https://apps.apple.com/app/id479431697\n");
    expect(text).toContain("  - Android: Play Store (https://play.google.com/store/apps/details?id=chrono)\n\nNo Switch version (yet?).");
  });
});

describe("blocksHtml", () => {
  it("closes every list it opens", () => {
    const html = blocksHtml(parseGuide(POST));
    expect(html.match(/<ul/g)).toHaveLength(2);
    expect(html.match(/<\/ul>/g)).toHaveLength(2);
    expect(html.match(/<li/g)).toHaveLength(4);
    expect(html.match(/<\/li>/g)).toHaveLength(4);
    expect(html).toContain("<strong>Steam</strong> (Windows)");
    expect(html).toContain(`<a href="https://play.google.com/store/apps/details?id=chrono"`);
    expect(blocksHtml(parseGuide("- a\n- b")).match(/<\/li>/g)).toHaveLength(2);
  });

  it("escapes what the host typed", () => {
    const html = blocksHtml(parseGuide(`**<script>x</script>** & <https://example.com/?a="b">`));
    expect(html).not.toContain("<script>");
    expect(html).toContain("<strong>&lt;script&gt;x&lt;/script&gt;</strong> &amp; ");
    expect(html).toContain(`href="https://example.com/?a=%22b%22"`);
  });
});
