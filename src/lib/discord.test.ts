import { describe, expect, it } from "vitest";
import type { Ballot } from "./ballot";
import {
  ballotMessage, bringingMessage, finishedMessage, nominationMessage, placeMessage, tipMessage, votingOpenMessage, winnerMessage,
} from "./discord";
import { gotmCycle, gotmResults, type Nomination } from "./gotm";

const ballot = (name: string, slots: string[], weeks: string[], libraries: string[]): Ballot => ({
  name, slots, weeks, libraries, driveMinutes: null, updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("ballotMessage", () => {
  it("announces a first ballot with the headline", () => {
    const msg = ballotMessage([], ballot("Ana", ["wed-18"], ["w3"], ["arcade"]));
    expect(msg).toContain("**Ana** voted, that's ballot #1");
    expect(msg).toContain("**3rd Wednesday, 6 to 8 PM at Arcade Library**");
    expect(msg).toContain("**Library:** Arcade Library with 1 of 1 in the first round");
  });

  it("flags a change of leader and the runner-up", () => {
    const previous = [ballot("Ana", ["wed-18"], ["w3"], ["arcade"])];
    const msg = ballotMessage(previous, ballot("Bo", ["sat-13"], ["w3"], ["arcade"]));
    expect(msg).toContain("Wednesday, 6 to 8 PM with 1 of 2, tied with Saturday, 1 to 3 PM");
    expect(msg).not.toContain("New leader");
    const third = ballotMessage([...previous, ballot("Bo", ["sat-13"], [], [])], ballot("Cy", ["sat-13"], [], []));
    expect(third).toContain("New leader, it was Wednesday, 6 to 8 PM");
  });

  it("treats a repeat name as an update, not a new ballot", () => {
    const previous = [ballot("Ana", ["wed-18"], [], [])];
    const msg = ballotMessage(previous, ballot("@ana", ["thu-18"], [], []));
    expect(msg).toContain("changed their ballot (1 total)");
    expect(msg).toContain("New leader, it was Wednesday");
  });

  it("neutralizes markdown and mentions in names", () => {
    expect(ballotMessage([], ballot("@everyone **hi**", ["wed-18"], [], []))).toContain("\\@everyone \\*\\*hi\\*\\*");
  });
});

describe("game of the month messages", () => {
  const nom = (id: string, title: string, extra: Partial<Nomination> = {}): Nomination => ({
    id, userId: "u", nominator: "Ana", wikidataId: null, title, platform: "SNES", year: 1995, cover: null, infoUrl: null, pitch: null, hltbId: null, beat: null, ...extra,
  });

  it("announces a nomination with its pitch, escaped", () => {
    const msg = nominationMessage(nom("a", "Chrono Trigger", { nominator: "@here", pitch: "Time\ntravel **rules**" }), 3);
    expect(msg).toContain("🎮 **\\@here** nominated **Chrono Trigger** (SNES, 1995) for the next game of the month");
    expect(msg).toContain("> Time travel \\*\\*rules\\*\\*");
    expect(msg).toContain("3 nominations so far");
  });

  it("links the title to its info page without an embed", () => {
    const msg = nominationMessage(nom("a", "Chrono Trigger", { infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger" }), 1);
    expect(msg).toContain("nominated **[Chrono Trigger](<https://en.wikipedia.org/wiki/Chrono_Trigger>)** (SNES, 1995)");
  });

  it("links other sites too, encoding parentheses", () => {
    const msg = nominationMessage(nom("a", "Tetris", { infoUrl: "https://en.wikipedia.org/wiki/Tetris_(Game_Boy_video_game)" }), 1);
    expect(msg).toContain("**[Tetris](<https://en.wikipedia.org/wiki/Tetris_%28Game_Boy_video_game%29>)**");
  });

  it("does not link anything but http(s)", () => {
    const msg = nominationMessage(nom("a", "Chrono Trigger", { infoUrl: "javascript:alert(1)" }), 1);
    expect(msg).toContain("nominated **Chrono Trigger** (SNES, 1995)");
  });

  it("says how long the game takes to beat when that is known", () => {
    const msg = nominationMessage(nom("a", "Chrono Trigger", { platform: "DS", beat: { seconds: 85320, console: "SNES" } }), 1);
    expect(msg).toContain("\n⏱️ About 24 hours to beat on SNES \\(RetroAchievements median\\)\n");
    expect(nominationMessage(nom("a", "Chrono Trigger"), 1)).not.toContain("to beat");
  });

  it("leaves out a missing year and pitch", () => {
    const msg = nominationMessage(nom("a", "Homebrew", { year: null }), 1);
    expect(msg).toContain("**Homebrew** (SNES) for");
    expect(msg).not.toContain("\n> ");
    expect(msg).toContain("1 nomination so far");
  });

  it("says when voting closes", () => {
    const cycle = gotmCycle(new Date("2026-10-14T17:30:00-07:00"));
    const msg = votingOpenMessage(cycle, 4);
    expect(msg).toContain("🗳️ Voting is open for the next game of the month!");
    expect(msg).toContain("Rank the 4 nominations by 7:45 PM");
  });

  it("names the winner with the deciding round, and says when to play it", () => {
    const noms = [nom("a", "Chrono Trigger"), nom("b", "EarthBound", { nominator: "Bo" }), nom("c", "Super Metroid")];
    const { result } = gotmResults(noms, [["b"], ["b"], ["a", "b"], ["c", "a"], ["a"]]);
    const msg = winnerMessage("2026-11", noms.find((n) => n.id === result.winner)!, result);
    expect(msg).toContain("🏆 The new game of the month is **Chrono Trigger** (SNES, 1995), nominated by Ana!");
    expect(msg).toContain("Start playing now, we'll talk about it at the Nov 18 meetup.");
    expect(msg).toContain("It won with 3 of 5 ballots after 2 rounds");
  });
});

describe("finishedMessage", () => {
  it("cheers a finish, escaping the name", () => {
    const msg = finishedMessage(true, "*Ana*", "A Link to the Past", { via: "honor", mastered: false, hardcore: false }, 1);
    expect(msg).toContain("🏁 **\\*Ana\\*** finished **A Link to the Past**, the game of the month!");
    expect(msg).toContain("1 member has finished it so far");
  });

  it("says so when the game is an older pick", () => {
    const msg = finishedMessage(false, "Ana", "A Link to the Past", { via: "honor", mastered: false, hardcore: false }, 4);
    expect(msg).toContain("**Ana** finished **A Link to the Past**, a past game of the month!");
  });

  it("says how RetroAchievements saw it", () => {
    const msg = finishedMessage(true, "Bo", "A Link to the Past", { via: "ra", mastered: true, hardcore: true }, 3);
    expect(msg).toContain("(mastered on RetroAchievements in hardcore)!");
    expect(msg).toContain("3 members have finished it so far");
  });
});

describe("bringingMessage", () => {
  it("says who is bringing what to which meetup, escaping what members typed", () => {
    const msg = bringingMessage(new Date("2026-12-16T18:00:00-08:00"), "*Ana*", "a CRT and @everyone's [Saturn](https://example.com)", 6);
    expect(msg).toContain("🎒 **\\*Ana\\*** is coming to the December 16 meetup and bringing: a CRT and \\@everyone's \\[Saturn\\]\\(https://example.com\\)");
    expect(msg).toContain("6 going so far: <https://sacretrogame.club/meetup#rsvp>");
  });
});

describe("retro map messages", () => {
  const place = { id: "p1", name: "Pixel *Palace*", category: "repair" as const, address: "1 J St, Sacramento, CA 95814", suggestedBy: "@Ana" };

  it("announces a new place with who suggested it and a link to it", () => {
    const msg = placeMessage(place);
    expect(msg).toContain("📍 New on the retro map: **Pixel \\*Palace\\*** (repairs and mods), suggested by \\@Ana");
    expect(msg).toContain("1 J St, Sacramento, CA 95814");
    expect(msg).toContain("<https://sacretrogame.club/map?place=p1>");
    expect(placeMessage({ ...place, suggestedBy: null })).not.toContain("suggested by");
  });

  it("quotes a tip on one line, escaping what the member typed", () => {
    const msg = tipMessage(place, "*Bo*", "Cash only.\nAsk for [Sam](https://example.com) @everyone");
    expect(msg).toContain("💬 **\\*Bo\\*** left a tip for **Pixel \\*Palace\\*** on the retro map");
    expect(msg).toContain("> Cash only. Ask for \\[Sam\\]\\(https://example.com\\) \\@everyone");
    expect(msg).toContain("<https://sacretrogame.club/map?place=p1>");
  });
});
