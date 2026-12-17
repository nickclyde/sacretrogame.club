import type { BeatTime } from "./gotm";
import type { RaBeatTimes, RaListedGame } from "./retroachievements";

// How long games take to beat: RetroAchievements' median times, and a link to HowLongToBeat.
// Nothing here makes a request, so the nominate form can use it in the browser.

/** A median from fewer players than this says little, so it isn't shown. */
export const MIN_PLAYERS = 10;

export function hltbUrl(id: number) {
  return `https://howlongtobeat.com/game/${id}`;
}

/** RetroAchievements' console names that differ from the platform names members pick from. */
const CONSOLES: Record<string, string> = {
  "NES/Famicom": "NES",
  "SNES/Super Famicom": "SNES",
  "Nintendo 64": "N64",
  "Game Boy Advance": "GBA",
  "Nintendo DS": "DS",
  "Nintendo 3DS": "3DS",
  "Genesis/Mega Drive": "Genesis",
  "32X": "Sega 32X",
  "PC Engine/TurboGrafx-16": "TurboGrafx-16",
  PlayStation: "PS1",
  "PlayStation 2": "PS2",
  "PlayStation 3": "PS3",
  "PlayStation Portable": "PSP",
};

/** Other names nominations use for a platform. RetroAchievements files Neo Geo games under Arcade. */
const ALIASES: Record<string, string> = { ngc: "gamecube", nds: "ds", "neo geo": "arcade" };

function platformKey(platform: string) {
  const key = platform.trim().toLowerCase();
  return ALIASES[key] ?? key;
}

const platformName = (raConsole: string) => CONSOLES[raConsole] ?? raConsole;

/** Whether a RetroAchievements console is the platform someone nominated. */
export function isPlatform(raConsole: string, platform: string) {
  return platformKey(platformName(raConsole)) === platformKey(platform);
}

/** A title without accents, punctuation, or a leading "The". */
function titleKey(title: string) {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the /, "");
}

/** Hacks and prototypes ("~Hack~ ...") and bonus sets ("... [Subset - Bonus]"), which have their own listings. */
export function isExtra(g: RaListedGame) {
  return g.title.startsWith("~") || g.title.includes("[Subset");
}

/**
 * Finds a game in one console's RetroAchievements list. Only the whole title counts: a near miss
 * is usually a sequel, and another game is worse than none. A listing can carry several names,
 * as in "Jerry Boy | Smart Ball", and the first is the main one.
 */
export function findByTitle(games: RaListedGame[], title: string): number | null {
  const key = titleKey(title);
  if (!key) return null;
  const listed = games
    .filter((g) => !isExtra(g))
    .map((g) => ({ id: g.id, names: g.title.split(" | ").map(titleKey) }));
  const match = listed.find((g) => g.names[0] === key) ?? listed.find((g) => g.names.includes(key));
  return match?.id ?? null;
}

/**
 * Picks the time to show from a game's RetroAchievements sets: the nominated platform's if there
 * is one, otherwise the one most players have beaten. Casual times come first, since the club
 * encourages guides and save states, and hardcore times fill in when too few casual players have
 * finished. Extras like bonus sets have no times, so they drop out.
 */
export function pickBeatTime(sets: RaBeatTimes[], platform: string): BeatTime | null {
  const usable = sets.flatMap((s) => {
    const median = [s.casual, s.hardcore].find((m) => m !== null && m.players >= MIN_PLAYERS);
    return median ? [{ ...median, console: s.console }] : [];
  });
  const same = usable.find((s) => isPlatform(s.console, platform));
  if (same) return { seconds: same.seconds, console: null };
  const [most] = usable.sort((a, b) => b.players - a.players);
  return most ? { seconds: most.seconds, console: platformName(most.console) } : null;
}

/** "45 minutes", "1 hour", "2.5 hours", or "24 hours": no more exact than a median deserves. */
function duration(seconds: number) {
  const minutes = Math.max(5, Math.round(seconds / 300) * 5);
  if (minutes < 60) return `${minutes} minutes`;
  const hours = seconds / 3600;
  const rounded = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours);
  return `${rounded} hour${rounded === 1 ? "" : "s"}`;
}

/** "about 5 hours to beat", naming the console if it isn't the nominated one. */
export function beatText(beat: BeatTime) {
  return `about ${duration(beat.seconds)} to beat${beat.console ? ` on ${beat.console}` : ""}`;
}

/** The same as a line of its own, saying where the number comes from. */
export function beatLine(beat: BeatTime) {
  const text = beatText(beat);
  return `${text[0].toUpperCase()}${text.slice(1)} (RetroAchievements median)`;
}
