import { describe, expect, it } from "vitest";
import { beatLine, beatText, findByTitle, hltbUrl, isPlatform, MIN_PLAYERS, pickBeatTime } from "./play-time";
import type { RaBeatTimes } from "./retroachievements";

const HOUR = 3600;
const set = (console: string, casual: [number, number] | null, hardcore: [number, number] | null = null): RaBeatTimes => ({
  console,
  casual: casual && { seconds: casual[0], players: casual[1] },
  hardcore: hardcore && { seconds: hardcore[0], players: hardcore[1] },
});

describe("pickBeatTime", () => {
  it("uses the casual time even when more players finished in hardcore", () => {
    expect(pickBeatTime([set("SNES/Super Famicom", [18000, 6000], [20000, 12000])], "SNES")).toEqual({ seconds: 18000, console: null });
  });

  it("falls back to hardcore when too few casual players finished", () => {
    expect(pickBeatTime([set("Saturn", [18000, MIN_PLAYERS - 1], [20000, MIN_PLAYERS])], "Saturn")).toEqual({ seconds: 20000, console: null });
  });

  it("shows nothing from a handful of players, a set without times, or no sets", () => {
    expect(pickBeatTime([set("Saturn", [18000, 9], [20000, 9])], "Saturn")).toBeNull();
    expect(pickBeatTime([set("NES/Famicom", null)], "NES")).toBeNull();
    expect(pickBeatTime([], "NES")).toBeNull();
  });

  it("prefers the nominated platform's set over a more popular one", () => {
    const sets = [set("Genesis/Mega Drive", [9000, 2000]), set("Master System", [5000, 50])];
    expect(pickBeatTime(sets, "Master System")).toEqual({ seconds: 5000, console: null });
  });

  it("otherwise uses the most played set and names its console", () => {
    const sets = [set("PlayStation", [90000, 40]), set("SNES/Super Famicom", [85000, 1000])];
    expect(pickBeatTime(sets, "DS")).toEqual({ seconds: 85000, console: "SNES" });
  });
});

describe("isPlatform", () => {
  it("matches RetroAchievements' console names to the names nominations use", () => {
    expect(isPlatform("GameCube", "GameCube")).toBe(true);
    expect(isPlatform("GameCube", "NGC")).toBe(true);
    expect(isPlatform("Genesis/Mega Drive", "Genesis")).toBe(true);
    expect(isPlatform("Arcade", "Neo Geo")).toBe(true);
    expect(isPlatform("PlayStation 2", "PS1")).toBe(false);
  });
});

describe("findByTitle", () => {
  const games = [
    { id: 30151, title: "~Hack~ Luigi's Mansion Beta Restoration" },
    { id: 4325, title: "Luigi's Mansion" },
    { id: 6836, title: "Contra [Subset - Multiplayer]" },
    { id: 1447, title: "Contra" },
    { id: 1632, title: "Contra Force" },
    { id: 2466, title: "Resident Evil 0" },
    { id: 1, title: "Final Fantasy VI | Final Fantasy III" },
    { id: 2, title: "The Adventures of Batman & Robin" },
  ];

  it("finds the game itself, not hacks, bonus sets, or sequels", () => {
    expect(findByTitle(games, "Luigi’s Mansion")).toBe(4325);
    expect(findByTitle(games, "Contra")).toBe(1447);
    expect(findByTitle(games, "Resident Evil")).toBeNull();
    expect(findByTitle(games, "Luigi's Mansion Beta Restoration")).toBeNull();
  });

  it("knows other names, articles, and ampersands, but prefers a main title", () => {
    expect(findByTitle(games, "Final Fantasy III")).toBe(1);
    expect(findByTitle([...games, { id: 3, title: "Final Fantasy III" }], "Final Fantasy III")).toBe(3);
    expect(findByTitle(games, "Adventures of Batman and Robin")).toBe(2);
  });

  it("never matches a title with nothing to compare", () => {
    expect(findByTitle([{ id: 1, title: "!!!" }], "???")).toBeNull();
  });
});

describe("beatText", () => {
  const text = (hours: number) => beatText({ seconds: hours * HOUR, console: null });

  it("rounds to what a median deserves", () => {
    expect(text(0.01)).toBe("about 5 minutes to beat");
    expect(text(0.74)).toBe("about 45 minutes to beat");
    expect(text(0.98)).toBe("about 1 hour to beat");
    expect(text(1.5)).toBe("about 1.5 hours to beat");
    expect(text(5.1)).toBe("about 5 hours to beat");
    expect(text(9.9)).toBe("about 10 hours to beat");
    expect(text(23.7)).toBe("about 24 hours to beat");
  });

  it("names the console when it isn't the nominated one", () => {
    expect(beatText({ seconds: 24 * HOUR, console: "SNES" })).toBe("about 24 hours to beat on SNES");
  });
});

describe("beatLine", () => {
  it("is a sentence that credits RetroAchievements", () => {
    expect(beatLine({ seconds: 5 * HOUR, console: null })).toBe("About 5 hours to beat (RetroAchievements median)");
  });
});

describe("hltbUrl", () => {
  it("links to the game's page", () => {
    expect(hltbUrl(1705)).toBe("https://howlongtobeat.com/game/1705");
  });
});
