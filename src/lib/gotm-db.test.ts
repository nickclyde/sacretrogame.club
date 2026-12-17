import { beforeEach, describe, expect, it } from "vitest";
import { signInWith } from "./auth/users";
import { resetDevDb } from "./db";
import { gotmCycle } from "./gotm";
import {
  addNomination,
  claimAnnouncement,
  currentCycle,
  getDescription,
  getGameBallot,
  getHowToPlay,
  listGameBallots,
  listNominations,
  listPastNominations,
  removeNomination,
  resetVoteTimes,
  saveGameBallot,
  setBeatTime,
  setDescription,
  setHowToPlay,
  setVoteTimes,
  storedWinner,
  type NewNomination,
} from "./gotm-db";

const KEY = "2026-11";
const game = (title: string, extra: Partial<NewNomination> = {}): NewNomination => ({
  wikidataId: null, title, platform: "SNES", year: null, cover: null, infoUrl: null, pitch: null, hltbId: null, ...extra,
});

async function user(name: string) {
  const r = await signInWith({ provider: "discord", subject: name, email: null, displayName: name }, null);
  if (!("userId" in r)) throw new Error("sign-in failed");
  return r.userId;
}

beforeEach(() => resetDevDb());

describe("nominations", () => {
  it("allow two per person per cycle", async () => {
    const ana = await user("Ana");
    expect(await addNomination(KEY, ana, game("Chrono Trigger"))).toHaveProperty("nomination.nominator", "Ana");
    expect(await addNomination(KEY, ana, game("EarthBound"))).toHaveProperty("nomination");
    expect(await addNomination(KEY, ana, game("Super Metroid"))).toEqual({ error: "limit" });
    expect(await addNomination("2026-12", ana, game("Super Metroid"))).toHaveProperty("nomination");
  });

  it("reject a game that is already nominated, by Wikidata id or title and platform", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    await addNomination(KEY, ana, game("Chrono Trigger", { wikidataId: "Q761815" }));
    expect(await addNomination(KEY, bo, game("Chrono Trigger (SNES)", { wikidataId: "Q761815" }))).toEqual({ error: "duplicate", by: "Ana" });
    expect(await addNomination(KEY, bo, game("chrono trigger"))).toEqual({ error: "duplicate", by: "Ana" });
    expect(await addNomination(KEY, bo, game("Chrono Trigger", { platform: "NDS" }))).toHaveProperty("nomination");
  });

  it("keep the HowLongToBeat id and the time to beat, in the current list and the past one", async () => {
    const ana = await user("Ana");
    const r = await addNomination(KEY, ana, game("Chrono Trigger", { wikidataId: "Q761815", platform: "DS", hltbId: 1705 }));
    if (!("nomination" in r)) throw new Error();
    expect(r.nomination).toMatchObject({ hltbId: 1705, beat: null });
    const beat = { seconds: 85000, console: "SNES" };
    await setBeatTime(r.nomination.id, beat);
    expect(await listNominations(KEY)).toMatchObject([{ hltbId: 1705, beat }]);
    expect(await listPastNominations("2026-12")).toMatchObject([{ hltbId: 1705, beat }]);
  });

  it("can be withdrawn by their nominator only before voting, and removed by admins any time", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const r = await addNomination(KEY, ana, game("Chrono Trigger"));
    if (!("nomination" in r)) throw new Error();
    const nominating = { ...gotmCycle(new Date("2026-10-01T12:00:00-07:00")), key: KEY };
    const voting = { ...nominating, phase: "voting" as const };

    expect(await removeNomination(r.nomination.id, { id: bo, isAdmin: false }, nominating)).toBe(false);
    expect(await removeNomination(r.nomination.id, { id: ana, isAdmin: false }, voting)).toBe(false);
    expect(await removeNomination(r.nomination.id, { id: bo, isAdmin: true }, voting)).toBe(true);
    expect(await listNominations(KEY)).toHaveLength(0);
    // A withdrawn slot can be used again.
    expect(await addNomination(KEY, ana, game("Chrono Trigger"))).toHaveProperty("nomination");
  });
});

describe("past nominations", () => {
  it("leave out the current cycle and anything withdrawn, and mark the winner", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const add = async (cycle: string, by: string, title: string) => {
      const r = await addNomination(cycle, by, game(title));
      if (!("nomination" in r)) throw new Error(r.error);
      return r.nomination.id;
    };
    await add("2026-11", ana, "Chrono Trigger");
    const winner = await add("2026-11", bo, "EarthBound");
    await claimAnnouncement("2026-11", "winner", winner);
    await add("2026-12", bo, "Chrono Trigger");
    const withdrawn = await add("2026-12", ana, "Super Metroid");
    await removeNomination(withdrawn, { id: ana, isAdmin: true }, gotmCycle());
    await add("2027-01", ana, "Chrono Trigger");

    const past = await listPastNominations("2027-01");
    expect(past.map((g) => [g.title, g.wonCycle])).toEqual([["Chrono Trigger", null], ["EarthBound", "2026-11"]]);
    expect(past[0].votes).toEqual([
      { cycle: "2026-12", nominators: ["Bo"] },
      { cycle: "2026-11", nominators: ["Ana"] },
    ]);
    expect(await listPastNominations("2026-11")).toEqual([]);
  });
});

describe("ballots", () => {
  it("keep one per person per cycle, replacing on save", async () => {
    const ana = await user("Ana");
    await saveGameBallot(KEY, ana, ["a", "b"]);
    await saveGameBallot(KEY, ana, ["b"]);
    expect(await getGameBallot(KEY, ana)).toEqual(["b"]);
    expect(await listGameBallots(KEY)).toEqual([{ name: "Ana", ranking: ["b"] }]);
    expect(await getGameBallot("2026-12", ana)).toBeNull();
  });
});

describe("vote times", () => {
  it("apply admin overrides to the current cycle and reset to the schedule", async () => {
    const now = new Date("2026-10-01T12:00:00-07:00");
    expect((await currentCycle(now)).phase).toBe("nominating");
    await setVoteTimes(KEY, { opensAt: new Date("2026-10-01T11:00:00-07:00") });
    expect((await currentCycle(now)).phase).toBe("voting");
    await setVoteTimes(KEY, { closesAt: new Date("2026-10-01T11:30:00-07:00") });
    expect((await currentCycle(now)).phase).toBe("closed");
    await resetVoteTimes(KEY);
    expect((await currentCycle(now)).phase).toBe("nominating");
  });
});

describe("announcements", () => {
  it("are claimed once each", async () => {
    expect(await claimAnnouncement(KEY, "opened")).toBe(true);
    expect(await claimAnnouncement(KEY, "opened")).toBe(false);
    expect(await storedWinner(KEY)).toEqual({ settled: false, winner: null });
    expect(await claimAnnouncement(KEY, "winner", null)).toBe(true);
    expect(await claimAnnouncement(KEY, "winner", null)).toBe(false);
    expect(await storedWinner(KEY)).toEqual({ settled: true, winner: null });
  });

  it("announce voting again after a reset, such as after a dry run", async () => {
    expect(await claimAnnouncement(KEY, "opened")).toBe(true);
    expect(await claimAnnouncement(KEY, "opened")).toBe(false);
    await resetVoteTimes(KEY);
    expect(await claimAnnouncement(KEY, "opened")).toBe(true);
  });

  it("remember the winning nomination, and forget it when the vote is reset", async () => {
    const ana = await user("Ana");
    const r = await addNomination(KEY, ana, game("Chrono Trigger"));
    if (!("nomination" in r)) throw new Error();
    await claimAnnouncement(KEY, "winner", r.nomination.id);
    expect((await storedWinner(KEY)).winner?.title).toBe("Chrono Trigger");
    await resetVoteTimes(KEY);
    expect(await storedWinner(KEY)).toEqual({ settled: false, winner: null });
  });
});

describe("how to play guide", () => {
  beforeEach(() => resetDevDb());

  it("is saved for a settled month, trimmed, and cleared by an empty one", async () => {
    await claimAnnouncement("2027-01", "winner", null);
    expect(await getHowToPlay("2027-01")).toBeNull();
    await setHowToPlay("2027-01", "\n- SNES\n");
    expect(await getHowToPlay("2027-01")).toBe("- SNES");
    await setHowToPlay("2027-01", "  ");
    expect(await getHowToPlay("2027-01")).toBeNull();
  });

  it("goes when a host resets the vote, along with the winner it was written for", async () => {
    await claimAnnouncement("2027-01", "winner", null);
    await setHowToPlay("2027-01", "- SNES");
    await resetVoteTimes("2027-01");
    expect(await getHowToPlay("2027-01")).toBeNull();
  });
});

describe("game description", () => {
  beforeEach(() => resetDevDb());

  it("is saved as one paragraph, even for a month with no vote, and cleared by an empty one", async () => {
    expect(await getDescription("2026-10")).toBeNull();
    await setDescription("2026-10", "  A top-down adventure\n\nacross two worlds. ");
    expect(await getDescription("2026-10")).toBe("A top-down adventure across two worlds.");
    await setDescription("2026-10", "Shorter.");
    expect(await getDescription("2026-10")).toBe("Shorter.");
    await setDescription("2026-10", " ");
    expect(await getDescription("2026-10")).toBeNull();
  });

  it("leaves a host's vote times alone", async () => {
    const opensAt = new Date("2027-01-20T20:00:00Z");
    await setVoteTimes("2027-02", { opensAt });
    await setDescription("2027-02", "A game.");
    expect((await currentCycle(new Date("2027-01-21T00:00:00Z"))).opensAt).toEqual(opensAt);
  });

  it("goes when a host resets the vote, along with the winner it described", async () => {
    await setDescription("2027-01", "A game.");
    await resetVoteTimes("2027-01");
    expect(await getDescription("2027-01")).toBeNull();
  });
});
