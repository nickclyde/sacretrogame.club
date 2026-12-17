import { MEETINGS } from "@/data/meeting";
import { VOTE_CLOSES_BEFORE_END_MIN, VOTE_OPENS_BEFORE_START_MIN } from "@/data/gotm";
import { tally, type IrvResult } from "./irv";
import { TZ, nextMeeting } from "./meeting";

export type Phase = "nominating" | "voting" | "closed";

export type Overrides = { voteOpensAt: Date | null; voteClosesAt: Date | null };

export type Cycle = {
  /** The month the winning game gets discussed, as YYYY-MM. Matches the keys of GAME_PICKS. */
  key: string;
  /** The meetup where the vote happens, the month before. */
  meeting: { start: Date; end: Date };
  opensAt: Date;
  closesAt: Date;
  phase: Phase;
};

const MINUTE = 60 * 1000;

/** A month key some number of months after (or, if negative, before) another. */
export function addMonths(key: string, n: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthKey(date: Date) {
  return date.toLocaleDateString("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
}

export function previousKey(key: string) {
  return addMonths(key, -1);
}

/** "November" for "2026-11". */
export function monthName(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long" });
}

/** The meetup held in a month, given as YYYY-MM. */
export function meetupIn(key: string) {
  const [y, m] = key.split("-").map(Number);
  return nextMeeting(MEETINGS, new Date(Date.UTC(y, m - 1, 1, 12)));
}

const shortDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const yearOf = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, year: "numeric" });

/** "Dec 16" for "2026-12": the day of that month's meetup. */
export function meetupDay(key: string) {
  return shortDay(meetupIn(key).start);
}

/** "Nov 18, 2026" for "2026-12": the meetup where that month's game was voted on. */
export function voteDay(key: string) {
  const { start } = meetupIn(previousKey(key));
  return `${shortDay(start)}, ${yearOf(start)}`;
}

/**
 * When a month's game is played, as "Nov 18 to Dec 16, 2026": from the meetup that picked it to
 * the one that discusses it. A game spans two calendar months, so members see these dates rather
 * than a month name.
 */
export function playWindow(key: string) {
  const end = meetupIn(key).start;
  const start = meetupIn(previousKey(key)).start;
  const from = yearOf(start) === yearOf(end) ? shortDay(start) : `${shortDay(start)}, ${yearOf(start)}`;
  return `${from} to ${shortDay(end)}, ${yearOf(end)}`;
}

/**
 * The vote that is coming up or underway. It belongs to the next meetup and stays current until
 * that meetup ends, then the following month's nominations open.
 */
export function gotmCycle(now = new Date(), overrides: Overrides = { voteOpensAt: null, voteClosesAt: null }): Cycle {
  const meeting = nextMeeting(MEETINGS, now);
  const opensAt = overrides.voteOpensAt ?? new Date(meeting.start.getTime() - VOTE_OPENS_BEFORE_START_MIN * MINUTE);
  const closesAt = overrides.voteClosesAt ?? new Date(meeting.end.getTime() - VOTE_CLOSES_BEFORE_END_MIN * MINUTE);
  const phase: Phase = now < opensAt ? "nominating" : now < closesAt ? "voting" : "closed";
  return { key: addMonths(monthKey(meeting.start), 1), meeting, opensAt, closesAt, phase };
}

/**
 * Box art with its pixel size, usually from a Wikipedia article. Rendered with `unoptimized`, so
 * browsers load it straight from the host: Wikimedia throttles the generic user agent that the
 * image optimizer sends.
 */
export type Cover = { src: string; width: number; height: number };

/** How long a game takes to beat, with the console if it isn't the nominated platform. */
export type BeatTime = { seconds: number; console: string | null };

export type Nomination = {
  id: string;
  userId: string;
  nominator: string;
  wikidataId: string | null;
  title: string;
  platform: string;
  year: number | null;
  cover: Cover | null;
  infoUrl: string | null;
  pitch: string | null;
  /** The game's id on howlongtobeat.com. */
  hltbId: number | null;
  /** From RetroAchievements, filled in shortly after the nomination is made. */
  beat: BeatTime | null;
};

export function nominationLabel(n: Pick<Nomination, "title" | "platform">) {
  return `${n.title} (${n.platform})`;
}

/** Instant runoff over the nominations, in the order they were made (earlier wins a full tie). */
export function gotmResults(nominations: Nomination[], rankings: string[][]): { result: IrvResult; labels: Record<string, string> } {
  return {
    result: tally(nominations.map((n) => n.id), rankings),
    labels: Object.fromEntries(nominations.map((n) => [n.id, nominationLabel(n)])),
  };
}
