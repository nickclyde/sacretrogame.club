import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInWith } from "./auth/users";
import { resetDevDb } from "./db";
import { addNomination, claimAnnouncement, getGuideState, saveGameBallot, setHowToPlay } from "./gotm-db";
import { guideDraftWanted, scriptAuthorized, submitGuideDraft } from "./guide-draft";

vi.mock("next/server", () => ({ after: (work: () => unknown) => work() }));

describe("scriptAuthorized", () => {
  afterEach(() => vi.unstubAllEnvs());
  const request = (auth?: string) => new Request("https://sacretrogame.club/api/gotm/guide-draft", { headers: auth ? { Authorization: auth } : {} });

  it("takes only the configured token", () => {
    vi.stubEnv("GUIDE_DRAFT_TOKEN", "s3cret-token");
    expect(scriptAuthorized(request("Bearer s3cret-token"))).toBe(true);
    expect(scriptAuthorized(request("Bearer s3cret-tokem"))).toBe(false);
    expect(scriptAuthorized(request("Bearer s3cret"))).toBe(false);
    expect(scriptAuthorized(request())).toBe(false);
  });

  it("lets nobody in when no token is configured", () => {
    vi.stubEnv("GUIDE_DRAFT_TOKEN", "");
    expect(scriptAuthorized(request("Bearer "))).toBe(false);
    expect(scriptAuthorized(request("Bearer undefined"))).toBe(false);
  });
});

// December 2026's meetup is Wednesday the 16th, 6 to 8:30 PM Pacific, and picks January's game.
describe("guide drafts", () => {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
  const at = (iso: string) => new Date(iso);

  async function pickWinner() {
    const r = await signInWith({ provider: "email", subject: "ana@example.com", email: "ana@example.com", displayName: "Ana" }, null);
    if (!("userId" in r)) throw new Error("sign-in failed");
    const n = await addNomination("2027-01", r.userId, {
      wikidataId: null, title: "Chrono Trigger", platform: "SNES", year: 1995, cover: null,
      infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger", pitch: null, hltbId: null,
    });
    if (!("nomination" in n)) throw new Error("nomination failed");
    await saveGameBallot("2027-01", r.userId, [n.nomination.id]);
    await claimAnnouncement("2027-01", "winner", n.nomination.id);
  }

  beforeEach(() => {
    resetDevDb();
    fetchMock.mockClear();
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("ADMIN_EMAILS", "host@example.com, cohost@example.com");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("wants nothing before the meetup, and says to ask again when it ends", async () => {
    await pickWinner();
    const { job, checkAgainAt } = await guideDraftWanted(at("2026-12-10T12:00:00-08:00"));
    expect(job).toBeNull();
    expect(checkAgainAt).toEqual(at("2026-12-16T20:30:00-08:00"));
    expect((await guideDraftWanted(at("2026-12-16T19:00:00-08:00"))).job).toBeNull();
  });

  it("wants a guide for the winner once the meetup is over", async () => {
    await pickWinner();
    const now = at("2026-12-16T20:40:00-08:00");
    const { job, checkAgainAt } = await guideDraftWanted(now);
    expect(job).toEqual({
      month: "2027-01",
      title: "Chrono Trigger",
      platform: "SNES",
      year: 1995,
      infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger",
      raGameIds: [],
      meetup: at("2027-01-20T18:00:00-08:00"),
    });
    expect(checkAgainAt.getTime() - now.getTime()).toBe(10 * 60 * 1000);
  });

  it("wants nothing when the vote had no winner, a host already saved a guide, or the email was dropped", async () => {
    const quiet = await guideDraftWanted(at("2026-12-16T20:40:00-08:00"));
    expect(quiet.job).toBeNull();
    expect(quiet.checkAgainAt).toEqual(at("2027-01-20T20:30:00-08:00"));

    resetDevDb();
    await pickWinner();
    await setHowToPlay("2027-01", "- SNES");
    expect((await guideDraftWanted(at("2026-12-16T20:40:00-08:00"))).job).toBeNull();

    resetDevDb();
    await pickWinner();
    expect((await guideDraftWanted(at("2026-12-22T12:00:00-08:00"))).job).not.toBeNull();
    expect((await guideDraftWanted(at("2026-12-23T12:00:00-08:00"))).job).toBeNull();
  });

  it("keeps the first draft for the month that wants one, without sending it, and tells the hosts once", async () => {
    await pickWinner();
    const now = at("2026-12-16T20:45:00-08:00");
    expect(await submitGuideDraft("2026-12", "- SNES", now)).toBe(false);
    expect(await submitGuideDraft("2027-01", "\n- SNES\n", now)).toBe(true);
    expect(await submitGuideDraft("2027-01", "- A second go", now)).toBe(false);
    expect(await getGuideState("2027-01")).toEqual({ saved: null, draft: "- SNES", raGameIds: [] });
    expect((await guideDraftWanted(now)).job).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    const mail = JSON.parse(init.body as string) as { to: string[]; subject: string; text: string };
    expect(url).toBe("https://api.resend.com/emails");
    expect(mail.to).toEqual(["host@example.com", "cohost@example.com"]);
    expect(mail.subject).toBe('A "how to play" draft for Chrono Trigger is ready to check');
    expect(mail.text).toContain("https://sacretrogame.club/account");
    expect(mail.text).toContain("until 9 AM on Saturday, December 19, then goes out without one.");
  });

  it("keeps the draft even when the hosts can't be told", async () => {
    await pickWinner();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await submitGuideDraft("2027-01", "- SNES", at("2026-12-16T20:45:00-08:00"))).toBe(true);
    expect((await getGuideState("2027-01")).draft).toBe("- SNES");
    vi.restoreAllMocks();
  });
});
