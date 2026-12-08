import { createHash, timingSafeEqual } from "node:crypto";
import { MEETINGS } from "@/data/meeting";
import { siteUrl } from "./club-mail";
import { monthKey } from "./gotm";
import { settle } from "./gotm-announce";
import { getGuideState, saveHowToPlayDraft } from "./gotm-db";
import { winnerMailTimes } from "./mail-schedule";
import { nextMeeting, TZ } from "./meeting";
import { countSent } from "./subscribers";

// Writing the "how to play" guide is a host's job, and a host can hand the first draft to a
// script of their own: it asks here which game needs a guide, writes one, and hands it in.
// A draft is never sent. It waits in the host controls until a host checks it and saves it.

/** Whether a request carries the hosts' script token. Without GUIDE_DRAFT_TOKEN set, nothing does. */
export function scriptAuthorized(request: Request) {
  const expected = process.env.GUIDE_DRAFT_TOKEN;
  const given = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!expected || !given) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export type GuideJob = {
  /** The month the game is discussed, which is what a draft is handed in for. */
  month: string;
  title: string;
  platform: string;
  year: number | null;
  /** Somewhere to read about the game, usually its Wikipedia article. */
  infoUrl: string | null;
  /** The RetroAchievements sets that count toward the leaderboard. */
  raGameIds: number[];
  /** When the club meets to talk about the game. */
  meetup: Date;
};

/**
 * The game that needs a guide written, if any: the winner picked at the last meetup, while its
 * email is still waiting and nobody has saved or drafted a guide. `checkAgainAt` tells the
 * script when the answer could change, so it can stay quiet until then. Outside the days after
 * a meetup this answers from the meetup schedule alone, without touching the database.
 */
export async function guideDraftWanted(now = new Date()): Promise<{ job: GuideJob | null; checkAgainAt: Date }> {
  const next = nextMeeting(MEETINGS, now);
  const month = monthKey(next.start);
  // Nothing changes until the next meetup has picked the next game.
  const nothing = { job: null, checkAgainAt: next.end };
  if (now >= winnerMailTimes(month).givenUp) return nothing;

  const winner = await settle(month);
  if (!winner) return nothing;
  const [guide, sent] = await Promise.all([getGuideState(month), countSent(`winner:${month}:`)]);
  if (guide.saved || guide.draft || sent) return nothing;
  return {
    job: {
      month,
      title: winner.title,
      platform: winner.platform,
      year: winner.year,
      infoUrl: winner.infoUrl,
      raGameIds: guide.raGameIds,
      meetup: next.start,
    },
    // A draft takes a few minutes to write, and the script may need another go.
    checkAgainAt: new Date(now.getTime() + 10 * 60 * 1000),
  };
}

/** Keeps a draft for the month that wants one, and tells the hosts. False if no draft is wanted for that month. */
export async function submitGuideDraft(month: string, text: string, now = new Date()): Promise<boolean> {
  const { job } = await guideDraftWanted(now);
  if (job?.month !== month || !(await saveHowToPlayDraft(month, text))) return false;
  await tellHosts(job, now);
  return true;
}

const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Emails the hosts listed in ADMIN_EMAILS that a draft is waiting. Hosts known only by their
 * Discord account get no email: an account's address is only used for what its member asked for.
 * Never throws, since the draft is already saved.
 */
async function tellHosts(job: GuideJob, now: Date) {
  const to = list(process.env.ADMIN_EMAILS);
  if (!to.length) return;
  const times = winnerMailTimes(job.month);
  const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const subject = `A "how to play" draft for ${job.title.replace(/\s+/g, " ").trim()} is ready to check`;
  const text = [
    `There is a draft guide to the ways to play ${job.title.replace(/\s+/g, " ").trim()}, waiting under Host controls on your account page:`,
    siteUrl("/account"),
    "Nothing has been sent. Check the facts and the links, fix anything that's off, preview the email, then press Save.",
    now < times.withoutGuide
      ? `The winner email waits for a saved guide until 9 AM on ${day(times.withoutGuide)}, then goes out without one.`
      : "The winner email is no longer waiting for a guide, so it may already be going out without one.",
  ].join("\n\n");

  const key = process.env.RESEND_API_KEY;
  try {
    if (!key) {
      if (process.env.NODE_ENV !== "production") console.log(`[dev] Email "${subject}" to ${to.join(", ")}:\n${text}`);
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_ANNOUNCE_FROM || "Sac Retro Game Club <admin@sacretrogame.club>", to, subject, text }),
    });
    if (!res.ok) throw new Error(`Resend returned ${res.status}`);
  } catch (e) {
    console.error("Couldn't tell the hosts about the draft guide", e);
  }
}
