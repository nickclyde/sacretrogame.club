// RetroAchievements web API. It has no OAuth, so members just tell us their username, and the
// site reads their public awards with the club's key in RA_API_KEY.

const API = "https://retroachievements.org/API";
const HEADERS = { "User-Agent": "sacretrogame.club (club game of the month board)" };

export type RaUser = { ulid: string; username: string };

export type RaAward = { gameId: number; kind: "beaten" | "mastered"; hardcore: boolean; at: Date };

/** Why a lookup failed, worded for a member. */
export class RaError extends Error {}

export function raConfigured() {
  return Boolean(process.env.RA_API_KEY);
}

export function raProfileUrl(username: string) {
  return `https://retroachievements.org/user/${encodeURIComponent(username)}`;
}

/** The game id in a link like https://retroachievements.org/game/355, or null. */
export function raGameIdFromUrl(url: string): number | null {
  const match = url.match(/^(?:https?:\/\/)?(?:www\.)?retroachievements\.org\/game\/(\d+)(?:[/?#]|$)/i);
  return match ? Number(match[1]) : null;
}

/**
 * Game ids typed by a host: numbers or RA game links, separated by commas or spaces.
 * Returns null if anything in the list is neither.
 */
export function parseRaGameIds(text: string): number[] | null {
  const ids: number[] = [];
  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const id = /^\d+$/.test(part) ? Number(part) : raGameIdFromUrl(part);
    if (!id) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Keeps the "Game Beaten" and "Mastery/Completion" awards from an API_GetUserAwards response. */
export function parseAwards(body: unknown): RaAward[] {
  const list = (body as { VisibleUserAwards?: unknown } | null)?.VisibleUserAwards;
  if (!Array.isArray(list)) return [];
  const kinds: Record<string, RaAward["kind"]> = { "Game Beaten": "beaten", "Mastery/Completion": "mastered" };
  return list.flatMap((a: { AwardType?: string; AwardData?: unknown; AwardDataExtra?: unknown; AwardedAt?: string }) => {
    const kind = a.AwardType ? kinds[a.AwardType] : undefined;
    const gameId = Number(a.AwardData);
    const at = new Date(a.AwardedAt ?? "");
    if (!kind || !Number.isInteger(gameId) || gameId <= 0 || Number.isNaN(at.getTime())) return [];
    return [{ gameId, kind, hardcore: Number(a.AwardDataExtra) === 1, at }];
  });
}

/** A member's progress on one set, counting only achievements earned since a given time. */
export type RaProgress = {
  /**
   * Steps toward "Game Beaten": the progression achievements, plus one for a win condition. If
   * the set has neither type, every achievement is a step.
   */
  stepsDone: number;
  stepsTotal: number;
  /** Whether the set has progression or win condition achievements. */
  beatable: boolean;
  earned: number;
  total: number;
  last: { title: string; badge: string; at: Date } | null;
};

/** RA gives most times in UTC without saying so, like "2026-10-03 17:51:02". */
function raDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const d = new Date(/(?:z|[+-]\d\d:?\d\d)$/i.test(value) ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Progress from an API_GetGameInfoAndUserProgress response. Unearned achievements have no dates. */
export function parseProgress(body: unknown, since: Date): RaProgress | null {
  const list = (body as { Achievements?: unknown } | null)?.Achievements;
  if (!list || typeof list !== "object") return null;
  type Raw = { Title?: string; BadgeName?: string; Type?: string | null; type?: string | null; DateEarned?: string; DateEarnedHardcore?: string };
  const all = Object.values(list as Record<string, Raw>).map((a) => {
    // The live API says Type and the docs say type. Replaying in hardcore after the pick counts.
    const dates = [raDate(a.DateEarned), raDate(a.DateEarnedHardcore)].filter((d): d is Date => d !== null && d >= since);
    const at = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
    return { title: a.Title ?? "", badge: a.BadgeName ?? "", type: a.Type ?? a.type ?? null, at };
  });
  const earned = all.filter((a) => a.at !== null);
  const progression = all.filter((a) => a.type === "progression");
  const wins = all.filter((a) => a.type === "win_condition");
  const beatable = progression.length + wins.length > 0;
  const last = earned.reduce<(typeof earned)[number] | null>((l, a) => (!l || a.at! > l.at! ? a : l), null);
  return {
    stepsDone: beatable ? progression.filter((a) => a.at).length + (wins.some((a) => a.at) ? 1 : 0) : earned.length,
    stepsTotal: beatable ? progression.length + (wins.length ? 1 : 0) : all.length,
    beatable,
    earned: earned.length,
    total: all.length,
    last: last ? { title: last.title, badge: last.badge, at: last.at! } : null,
  };
}

export function raBadgeUrl(badge: string) {
  return `https://media.retroachievements.org/Badge/${encodeURIComponent(badge)}.png`;
}

/**
 * RA answers 429 (with no Retry-After) past about 4 calls a second: a burst of 8 or so gets
 * through, then one call per 250 ms. So calls start at least gapMs apart, however many are asked
 * for at once, and a 429 waits and tries again. Tests turn the waits off.
 */
export const RA_PACING = { gapMs: 400, retryMs: [1000, 2500] };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let nextCallAt = 0;

/** Waits for this call's turn. Turns are handed out before the first await, so parallel calls line up in order. */
async function turn() {
  const now = performance.now();
  const at = Math.max(now, nextCallAt);
  nextCallAt = at + RA_PACING.gapMs;
  if (at > now) await sleep(at - now);
}

async function call(endpoint: string, params: Record<string, string>): Promise<unknown> {
  const key = process.env.RA_API_KEY;
  if (!key) throw new RaError("RetroAchievements isn't set up on this site.");
  // The key is in the URL, so never log it.
  const url = `${API}/${endpoint}.php?${new URLSearchParams({ ...params, y: key })}`;
  for (let attempt = 0; ; attempt++) {
    await turn();
    const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res) throw new RaError("RetroAchievements didn't answer. Try again in a bit.");
    if (res.status === 404) return null;
    if (res.status === 429) {
      if (attempt >= RA_PACING.retryMs.length) throw new RaError("RetroAchievements is busy. Try again in a few minutes.");
      await sleep(RA_PACING.retryMs[attempt]);
      continue;
    }
    if (!res.ok) throw new RaError(`RetroAchievements returned an error (${res.status}). Try again later.`);
    return res.json();
  }
}

/** Looks up a username. Returns null if there is no such user. */
export async function resolveUser(name: string): Promise<RaUser | null> {
  const body = (await call("API_GetUserProfile", { u: name })) as { ULID?: string; User?: string } | null;
  return body?.ULID && body.User ? { ulid: body.ULID, username: body.User } : null;
}

/** Every visible beaten and mastery award, in one call however many games there are. */
export async function userAwards(ulid: string): Promise<RaAward[]> {
  return parseAwards(await call("API_GetUserAwards", { u: ulid }));
}

/** A member's progress on one set since the given time. Returns null if RA doesn't know the game. */
export async function gameProgress(ulid: string, gameId: number, since: Date): Promise<RaProgress | null> {
  return parseProgress(await call("API_GetGameInfoAndUserProgress", { g: String(gameId), u: ulid }), since);
}

/** A median time and how many players it comes from. */
export type RaMedian = { seconds: number; players: number };

/** How long one set's game takes to beat. Casual and hardcore count separate groups of players. */
export type RaBeatTimes = { console: string; casual: RaMedian | null; hardcore: RaMedian | null };

/** Times to beat from an API_GetGameProgression response. Null medians mean nobody has beaten it. */
export function parseBeatTimes(body: unknown): RaBeatTimes | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b.ConsoleName !== "string") return null;
  const median = (time: unknown, players: unknown): RaMedian | null => {
    const seconds = Math.round(Number(time));
    const count = Number(players);
    return seconds > 0 && count > 0 ? { seconds, players: count } : null;
  };
  return {
    console: b.ConsoleName,
    casual: median(b.MedianTimeToBeat, b.TimesUsedInBeatMedian),
    hardcore: median(b.MedianTimeToBeatHardcore, b.TimesUsedInHardcoreBeatMedian),
  };
}

/** How long a game takes to beat. Returns null if RA doesn't know the game. */
export async function beatTimes(gameId: number): Promise<RaBeatTimes | null> {
  return parseBeatTimes(await call("API_GetGameProgression", { i: String(gameId) }));
}

export type RaConsole = { id: number; name: string };
export type RaListedGame = { id: number; title: string };

/** Every console RA covers. */
export async function raConsoles(): Promise<RaConsole[]> {
  const body = await call("API_GetConsoleIDs", {});
  if (!Array.isArray(body)) return [];
  return body.map((c: { ID: number; Name: string }) => ({ id: c.ID, name: c.Name }));
}

/** The games on a console that have achievements. A few hundred KB for the big ones. */
export async function raGameList(consoleId: number): Promise<RaListedGame[]> {
  const body = await call("API_GetGameList", { i: String(consoleId), f: "1" });
  if (!Array.isArray(body)) return [];
  return body.map((g: { ID: number; Title: string }) => ({ id: g.ID, title: g.Title }));
}
