import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_HOURS, WINNER_DAYS_AFTER } from "@/data/emails";
import { signInWith } from "./auth/users";
import { resetDevDb } from "./db";
import { gotmCycle, meetupIn } from "./gotm";
import { addNomination, claimAnnouncement, saveGameBallot, setHowToPlay } from "./gotm-db";
import { reminderDue, sendDueMailLater, winnerDue } from "./mail-schedule";
import { pacificDay } from "./meeting";
import { setSubscribed } from "./subscribers";

// Outside a request there is nothing to run after, so run the work right away and keep its promise.
const deferred: Promise<unknown>[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => deferred.push(Promise.resolve(work())) }));

// December 2026's meetup is Wednesday the 16th, 6 to 8:30 PM Pacific. Voting opens at 3 PM.
describe("reminderDue", () => {
  const due = (iso: string) => {
    const now = new Date(iso);
    return reminderDue(gotmCycle(now), now);
  };

  it("starts at 9 AM a week before the meetup", () => {
    expect(due("2026-12-08T12:00:00-08:00")).toBe(false);
    expect(due("2026-12-09T08:59:00-08:00")).toBe(false);
    expect(due("2026-12-09T09:00:00-08:00")).toBe(true);
  });

  it("waits for morning rather than sending at night", () => {
    expect(due("2026-12-09T19:59:00-08:00")).toBe(true);
    expect(due("2026-12-09T20:00:00-08:00")).toBe(false);
    expect(due("2026-12-10T03:00:00-08:00")).toBe(false);
    expect(due("2026-12-10T10:00:00-08:00")).toBe(true);
  });

  it("stops once voting opens, and stays quiet after the meetup", () => {
    expect(due("2026-12-16T14:59:00-08:00")).toBe(true);
    expect(due("2026-12-16T15:00:00-08:00")).toBe(false);
    expect(due("2026-12-17T10:00:00-08:00")).toBe(false);
  });

  it("follows daylight saving time", () => {
    // July 2026's meetup is Wednesday the 8th, on the 2nd week rule.
    expect(due("2026-07-01T08:59:00-07:00")).toBe(false);
    expect(due("2026-07-01T09:00:00-07:00")).toBe(true);
  });
});

describe("winnerDue", () => {
  const due = (iso: string, hasGuide = true) => winnerDue(meetupIn("2026-12"), hasGuide, new Date(iso));

  it("starts the morning after the meetup when a guide is ready", () => {
    expect(due("2026-12-16T20:45:00-08:00")).toBe(false);
    expect(due("2026-12-17T08:59:00-08:00")).toBe(false);
    expect(due("2026-12-17T09:00:00-08:00")).toBe(true);
    expect(due("2026-12-17T20:00:00-08:00")).toBe(false);
  });

  it("waits two more days for a guide, then goes without one", () => {
    expect(due("2026-12-17T09:00:00-08:00", false)).toBe(false);
    expect(due("2026-12-18T19:00:00-08:00", false)).toBe(false);
    expect(due("2026-12-19T08:59:00-08:00", false)).toBe(false);
    expect(due("2026-12-19T09:00:00-08:00", false)).toBe(true);
  });

  it("comes due on a different UTC day than voting opens, so the two emails never share Resend's daily allowance", () => {
    const utcDay = (d: Date) => d.toISOString().slice(0, 10);
    // A winter and a summer meetup: the allowance resets at 4 PM Pacific in one and 5 PM in the other.
    for (const iso of ["2026-12-10T12:00:00-08:00", "2026-07-01T12:00:00-07:00"]) {
      const cycle = gotmCycle(new Date(iso));
      const first = pacificDay(cycle.meeting.end, WINNER_DAYS_AFTER, EMAIL_HOURS.from);
      expect(winnerDue(cycle.meeting, true, first)).toBe(true);
      expect(utcDay(first)).not.toBe(utcDay(cycle.opensAt));
    }
  });

  it("gives up after a week", () => {
    expect(due("2026-12-22T19:00:00-08:00")).toBe(true);
    expect(due("2026-12-22T19:00:00-08:00", false)).toBe(true);
    expect(due("2026-12-23T10:00:00-08:00")).toBe(false);
  });
});

describe("sendDueMailLater", () => {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
  const sent = () => fetchMock.mock.calls.flatMap(([, init]) => JSON.parse(init.body as string) as { subject: string; text: string }[]);

  async function subscriber() {
    const r = await signInWith({ provider: "email", subject: "ana@example.com", email: "ana@example.com", displayName: "Ana" }, null);
    if (!("userId" in r)) throw new Error("sign-in failed");
    await setSubscribed(r.userId, true);
    return r.userId;
  }

  async function visit(iso: string) {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });
    sendDueMailLater(gotmCycle());
    // Deferred work can defer more work.
    for (let i = 0; i < deferred.length; i++) await deferred[i];
  }

  beforeEach(() => {
    resetDevDb();
    fetchMock.mockClear();
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    deferred.length = 0;
  });

  it("emails the reminder once it is due, and only once", async () => {
    await subscriber();
    await visit("2026-12-08T12:00:00-08:00");
    expect(sent()).toHaveLength(0);

    await visit("2026-12-09T09:30:00-08:00");
    await visit("2026-12-10T09:30:00-08:00");
    expect(sent()).toHaveLength(1);
    expect(sent()[0].subject).toBe("Sac Retro Game Club meets Wednesday, December 16");
    expect(sent()[0].text).toContain("We'll also pick the next game together. Nobody has nominated a game yet");
  });

  /** The December meetup picked Chrono Trigger for January and told Discord. */
  async function pickWinner() {
    const ana = await subscriber();
    const r = await addNomination("2027-01", ana, {
      wikidataId: null, title: "Chrono Trigger", platform: "SNES", year: 1995, cover: null, infoUrl: null, pitch: null, hltbId: null,
    });
    if (!("nomination" in r)) throw new Error("nomination failed");
    await saveGameBallot("2027-01", ana, [r.nomination.id]);
    await claimAnnouncement("2027-01", "winner", r.nomination.id);
  }

  it("emails the winner with the host's guide from the day after the meetup, and only once", async () => {
    await pickWinner();
    await setHowToPlay("2027-01", "**SNES**: the game as it shipped.\n- Steam: <https://store.steampowered.com/app/613830>");

    await visit("2026-12-16T20:45:00-08:00");
    expect(sent()).toHaveLength(0);

    await visit("2026-12-17T09:30:00-08:00");
    await visit("2026-12-17T12:00:00-08:00");
    expect(sent()).toHaveLength(1);
    expect(sent()[0].subject).toBe("The new game of the month is Chrono Trigger");
    expect(sent()[0].text).toContain("won the club vote at the Dec 16 meetup with 1 of 1 ballots in the first round.");
    expect(sent()[0].text).toContain("How to play\n\nSNES: the game as it shipped.\n\n- Steam: https://store.steampowered.com/app/613830");
  });

  it("holds the winner for a guide, sends as soon as one is saved, and goes without one in the end", async () => {
    await pickWinner();
    await visit("2026-12-17T09:30:00-08:00");
    await visit("2026-12-18T15:00:00-08:00");
    expect(sent()).toHaveLength(0);

    await setHowToPlay("2027-01", "- SNES");
    await visit("2026-12-18T15:05:00-08:00");
    expect(sent()).toHaveLength(1);
    expect(sent()[0].text).toContain("How to play\n\n- SNES");

    // Another month, with no guide written.
    resetDevDb();
    fetchMock.mockClear();
    await pickWinner();
    await visit("2026-12-18T15:00:00-08:00");
    expect(sent()).toHaveLength(0);
    await visit("2026-12-19T09:30:00-08:00");
    expect(sent()).toHaveLength(1);
    expect(sent()[0].text).not.toContain("How to play");
  });

  it("sends no winner email when the vote had no winner", async () => {
    await subscriber();
    await visit("2026-12-17T09:30:00-08:00");
    expect(sent()).toHaveLength(0);
  });
});
