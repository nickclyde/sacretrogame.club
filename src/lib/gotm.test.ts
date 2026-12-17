import { describe, expect, it } from "vitest";
import { gotmCycle, gotmResults, meetupDay, monthName, playWindow, previousKey, voteDay, type Nomination } from "./gotm";

const at = (iso: string) => new Date(iso);

describe("gotmCycle", () => {
  it("votes at the October meetup for November's game", () => {
    const c = gotmCycle(at("2026-09-23T12:00:00-07:00"));
    expect(c.key).toBe("2026-11");
    expect(c.phase).toBe("nominating");
    expect(c.meeting.start).toEqual(at("2026-10-14T18:00:00-07:00"));
    expect(c.opensAt).toEqual(at("2026-10-14T15:00:00-07:00"));
    expect(c.closesAt).toEqual(at("2026-10-14T19:45:00-07:00"));
  });

  it("moves through voting and closed during the meetup", () => {
    expect(gotmCycle(at("2026-10-14T14:59:59-07:00")).phase).toBe("nominating");
    expect(gotmCycle(at("2026-10-14T15:00:00-07:00")).phase).toBe("voting");
    expect(gotmCycle(at("2026-10-14T19:44:59-07:00")).phase).toBe("voting");
    expect(gotmCycle(at("2026-10-14T19:45:00-07:00")).phase).toBe("closed");
    expect(gotmCycle(at("2026-10-14T19:59:59-07:00")).key).toBe("2026-11");
  });

  it("opens the next month's nominations when the meetup ends", () => {
    const c = gotmCycle(at("2026-10-14T20:00:00-07:00"));
    expect(c.key).toBe("2026-12");
    expect(c.phase).toBe("nominating");
  });

  it("follows Pacific time across the fall DST change", () => {
    const c = gotmCycle(at("2026-10-20T12:00:00-07:00"));
    expect(c.meeting.start).toEqual(at("2026-11-18T18:00:00-08:00"));
    expect(c.opensAt).toEqual(at("2026-11-18T15:00:00-08:00"));
  });

  it("rolls over the year", () => {
    expect(gotmCycle(at("2026-12-01T12:00:00-08:00")).key).toBe("2027-01");
  });

  it("uses admin overrides", () => {
    const now = at("2026-10-01T12:00:00-07:00");
    expect(gotmCycle(now, { voteOpensAt: at("2026-10-01T11:00:00-07:00"), voteClosesAt: null }).phase).toBe("voting");
    const closedEarly = gotmCycle(at("2026-10-14T19:00:00-07:00"), { voteOpensAt: null, voteClosesAt: at("2026-10-14T18:50:00-07:00") });
    expect(closedEarly.phase).toBe("closed");
  });
});

describe("month helpers", () => {
  it("names and steps months", () => {
    expect(monthName("2026-11")).toBe("November");
    expect(previousKey("2027-01")).toBe("2026-12");
  });

  it("names a month's meetup by its day, whichever rule set it", () => {
    expect(meetupDay("2026-10")).toBe("Oct 14");
    expect(meetupDay("2026-12")).toBe("Dec 16");
  });

  it("dates the vote for a month's game, at the meetup before", () => {
    expect(voteDay("2026-12")).toBe("Nov 18, 2026");
    expect(voteDay("2027-01")).toBe("Dec 16, 2026");
  });

  it("says when a game is played, from the meetup that picked it to the one that discusses it", () => {
    expect(playWindow("2026-12")).toBe("Nov 18 to Dec 16, 2026");
    expect(playWindow("2027-01")).toBe("Dec 16, 2026 to Jan 20, 2027");
    // The first game was picked at the first meetup, on September 9.
    expect(playWindow("2026-10")).toBe("Sep 9 to Oct 14, 2026");
  });
});

describe("gotmResults", () => {
  const nom = (id: string, title: string): Nomination => ({
    id, userId: "u", nominator: "Ana", wikidataId: null, title, platform: "SNES", year: null, cover: null, infoUrl: null, pitch: null, hltbId: null, beat: null,
  });

  it("ranks nominations by instant runoff with labels", () => {
    const noms = [nom("a", "Chrono Trigger"), nom("b", "EarthBound"), nom("c", "Super Metroid")];
    const { result, labels } = gotmResults(noms, [["a"], ["b", "a"], ["c", "a"], ["a"], ["b"]]);
    expect(result.winner).toBe("a");
    expect(labels.b).toBe("EarthBound (SNES)");
  });

  it("breaks a dead heat in favor of the earlier nomination", () => {
    const noms = [nom("a", "Chrono Trigger"), nom("b", "EarthBound")];
    expect(gotmResults(noms, [["a"], ["b"]]).result.winner).toBe("a");
  });

  it("ignores ballots for removed nominations", () => {
    expect(gotmResults([nom("b", "EarthBound")], [["gone", "b"]]).result).toMatchObject({ winner: "b", ballots: 1 });
  });
});
