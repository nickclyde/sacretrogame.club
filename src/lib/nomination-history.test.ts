import { describe, expect, it } from "vitest";
import { findPast, groupPastNominations, nominateAgainPath, pastLabel, type PastNomination } from "./nomination-history";

let id = 0;
const nom = (cycle: string, title: string, extra: Partial<PastNomination> = {}): PastNomination => ({
  id: `n${++id}`, userId: "u", nominator: "Ana", wikidataId: null, title, platform: "SNES", year: null, cover: null,
  infoUrl: null, pitch: null, hltbId: null, beat: null, cycle, won: false, ...extra,
});
const counts = (rows: PastNomination[]) => groupPastNominations(rows).map((g) => [g.title, g.votes.length]);

describe("groupPastNominations", () => {
  it("counts a game once per vote, most nominated first, then most recent", () => {
    const rows = [
      nom("2027-01", "EarthBound"),
      nom("2026-12", "Super Metroid"),
      nom("2026-12", "Chrono Trigger"),
      nom("2026-11", "chrono trigger "),
    ];
    expect(counts(rows)).toEqual([["Chrono Trigger", 2], ["EarthBound", 1], ["Super Metroid", 1]]);
  });

  it("counts two versions in the same vote once, and lists both", () => {
    const [game, ...rest] = groupPastNominations([
      nom("2026-12", "Chrono Trigger", { wikidataId: "Q1", platform: "DS", nominator: "Bo" }),
      nom("2026-12", "Chrono Trigger", { wikidataId: "Q1" }),
    ]);
    expect(rest).toEqual([]);
    expect(game.platforms).toEqual(["DS", "SNES"]);
    expect(game.votes).toEqual([{ cycle: "2026-12", nominators: ["Bo", "Ana"] }]);
  });

  it("adds a hand-entered title to the one Wikidata game that has it, and shows the Wikidata details", () => {
    const [game, ...rest] = groupPastNominations([
      nom("2026-12", "chrono trigger", { platform: "PS1" }),
      nom("2026-11", "Chrono Trigger", { id: "from-search", wikidataId: "Q1", year: 1995 }),
    ]);
    expect(rest).toEqual([]);
    expect(game).toMatchObject({ id: "from-search", wikidataId: "Q1", title: "Chrono Trigger", year: 1995, platforms: ["PS1", "SNES"] });
    expect(game.votes.map((v) => v.cycle)).toEqual(["2026-12", "2026-11"]);
  });

  it("keeps different games with the same title apart", () => {
    const groups = groupPastNominations([
      nom("2027-01", "Castlevania"),
      nom("2026-12", "Castlevania", { wikidataId: "Q1" }),
      nom("2026-11", "Castlevania", { wikidataId: "Q2" }),
    ]);
    expect(groups.map((g) => g.wikidataId)).toEqual([null, "Q1", "Q2"]);
  });

  it("uses an older nomination's time to beat when the newest has none", () => {
    const beat = { seconds: 18000, console: null };
    const [game] = groupPastNominations([
      nom("2026-12", "Chrono Trigger", { wikidataId: "Q1", hltbId: 1705 }),
      nom("2026-11", "Chrono Trigger", { wikidataId: "Q1", beat }),
    ]);
    expect(game).toMatchObject({ hltbId: 1705, beat });
  });

  it("remembers the vote a game won", () => {
    const rows = [nom("2026-12", "EarthBound", { won: true }), nom("2026-11", "EarthBound"), nom("2026-11", "Super Metroid")];
    expect(groupPastNominations(rows).map((g) => g.wonCycle)).toEqual(["2026-12", null]);
  });
});

describe("findPast", () => {
  const a = { wikidataId: "Q1", title: "Castlevania" };
  const b = { wikidataId: "Q2", title: "Castlevania" };
  const hand = { wikidataId: null, title: "Chrono Trigger" };

  it("goes by Wikidata id first", () => {
    expect(findPast([a, b], { wikidataId: "Q2", title: "Anything" })).toBe(b);
    expect(findPast([a], { wikidataId: "Q3", title: "Castlevania" })).toBeUndefined();
  });

  it("matches by title when only one game can be meant", () => {
    expect(findPast([a], { wikidataId: null, title: " castlevania" })).toBe(a);
    expect(findPast([a, b], { wikidataId: null, title: "Castlevania" })).toBeUndefined();
    expect(findPast([hand], { wikidataId: "Q9", title: "Chrono Trigger" })).toBe(hand);
  });
});

describe("wording and links", () => {
  it("says how often a game came up, or that it was picked", () => {
    expect(pastLabel({ times: 1, wonCycle: null })).toBe("Nominated once before");
    expect(pastLabel({ times: 2, wonCycle: null })).toBe("Nominated twice before");
    expect(pastLabel({ times: 3, wonCycle: null })).toBe("Nominated 3 times before");
    expect(pastLabel({ times: 3, wonCycle: "2026-12" })).toBe("Already a game of the month");
  });

  it("links to the nominate form", () => {
    expect(nominateAgainPath("abc")).toBe("/game-of-the-month?nominate=abc#nominate");
  });
});
