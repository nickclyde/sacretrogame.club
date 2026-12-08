import { afterEach, describe, expect, it, vi } from "vitest";
import { trimIntro, wikipediaArticle, wikipediaCover, wikipediaIntro } from "./wikipedia";

describe("wikipediaArticle", () => {
  it("reads the language and title, including mobile links", () => {
    expect(wikipediaArticle("https://en.wikipedia.org/wiki/Chrono_Trigger")).toEqual({ lang: "en", title: "Chrono_Trigger" });
    expect(wikipediaArticle("https://ja.m.wikipedia.org/wiki/%E3%82%AF%E3%83%AD%E3%83%8E")).toEqual({ lang: "ja", title: "クロノ" });
  });

  it("ignores other sites and non-article pages", () => {
    expect(wikipediaArticle("https://www.mobygames.com/game/4501")).toBeNull();
    expect(wikipediaArticle("https://en.wikipedia.org/w/index.php?title=Chrono_Trigger")).toBeNull();
    expect(wikipediaArticle("https://en.wikipedia.org.evil.example/wiki/X")).toBeNull();
  });
});

describe("wikipediaCover", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubSummary(page: object) {
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json(page));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("uses the original image without tracking parameters", async () => {
    const fetch = stubSummary({
      originalimage: { source: "https://upload.wikimedia.org/wikipedia/en/a/a7/Chrono_Trigger.jpg?utm_source=x", width: 370, height: 270 },
    });
    expect(await wikipediaCover("https://en.wikipedia.org/wiki/Chrono_Trigger")).toEqual({
      src: "https://upload.wikimedia.org/wikipedia/en/a/a7/Chrono_Trigger.jpg",
      width: 370,
      height: 270,
    });
    expect(fetch.mock.calls[0][0]).toBe("https://en.wikipedia.org/api/rest_v1/page/summary/Chrono_Trigger");
  });

  it("falls back to the thumbnail when the original is an SVG", async () => {
    stubSummary({
      originalimage: { source: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Logo.svg", width: 512, height: 200 },
      thumbnail: { source: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Logo.svg/330px-Logo.svg.png", width: 330, height: 129 },
    });
    expect(await wikipediaCover("https://en.wikipedia.org/wiki/Tetris")).toMatchObject({ width: 330, height: 129 });
  });

  it("uses the thumbnail when the original is very large", async () => {
    stubSummary({
      originalimage: { source: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Cabinet.jpg", width: 3000, height: 4000 },
      thumbnail: { source: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Cabinet.jpg/330px-Cabinet.jpg", width: 330, height: 440 },
    });
    expect(await wikipediaCover("https://en.wikipedia.org/wiki/Cabinet")).toMatchObject({ width: 330, height: 440 });
  });

  it("skips images hosted anywhere else, and non-Wikipedia links", async () => {
    const fetch = stubSummary({ originalimage: { source: "https://example.com/a.jpg", width: 1, height: 1 } });
    expect(await wikipediaCover("https://en.wikipedia.org/wiki/X")).toBeNull();
    expect(await wikipediaCover("https://example.com/wiki/X")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("trimIntro", () => {
  it("keeps the opening paragraphs that fit", () => {
    expect(trimIntro("One.\nTwo two.\n\nThree three three.", 12)).toEqual(["One.", "Two two."]);
    expect(trimIntro("One.\nTwo.", 100)).toEqual(["One.", "Two."]);
    expect(trimIntro("")).toEqual([]);
  });

  it("cuts a long first paragraph back to whole sentences", () => {
    expect(trimIntro("First one. Second one. Third one is long.", 25)).toEqual(["First one. Second one."]);
    expect(trimIntro("No full stop anywhere in this long line", 10)).toEqual([]);
  });
});

describe("wikipediaIntro", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks Wikipedia for the plain introduction of the linked article", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ query: { pages: [{ extract: "Chrono Trigger is a 1995 game.\nIt did well." }] } }),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await wikipediaIntro("https://en.wikipedia.org/wiki/Chrono_Trigger")).toEqual(["Chrono Trigger is a 1995 game.", "It did well."]);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://en.wikipedia.org/w/api.php");
    expect(url.searchParams.get("titles")).toBe("Chrono_Trigger");
    expect(url.searchParams.get("exintro")).toBe("1");
  });

  it("gives nothing for other sites, missing pages, or when Wikipedia is down", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ query: { pages: [{ missing: true }] } }));
    vi.stubGlobal("fetch", fetch);
    expect(await wikipediaIntro("https://www.mobygames.com/game/4501")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    expect(await wikipediaIntro("https://en.wikipedia.org/wiki/Nope")).toEqual([]);
    fetch.mockRejectedValueOnce(new Error("down"));
    expect(await wikipediaIntro("https://en.wikipedia.org/wiki/Chrono_Trigger")).toEqual([]);
  });
});
