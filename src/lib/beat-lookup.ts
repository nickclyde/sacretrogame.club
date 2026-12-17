import type { BeatTime } from "./gotm";
import { findByTitle, isPlatform, pickBeatTime } from "./play-time";
import { beatTimes, raConfigured, raConsoles, raGameList } from "./retroachievements";
import { getPlayTimeIds } from "./wikidata";

// RA asks for data like this to be cached, so each instance loads a list once. Failures aren't kept.
const loaded = new Map<string, Promise<unknown>>();

function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const known = loaded.get(key) as Promise<T> | undefined;
  if (known) return known;
  const loading = load();
  loaded.set(key, loading);
  loading.catch(() => loaded.delete(key));
  return loading;
}

type Game = { title: string; platform: string };

/** The game's id in RetroAchievements' own list for the nominated platform. */
async function idByTitle({ title, platform }: Game): Promise<number | null> {
  const consoles = await once("consoles", raConsoles);
  const match = consoles.find((c) => isPlatform(c.name, platform));
  if (!match) return null;
  return findByTitle(await once(`games:${match.id}`, () => raGameList(match.id)), title);
}

/**
 * How long a game takes to beat. RetroAchievements' own lists come first, because Wikidata is
 * missing the ids of many games. The ids it does have cover other consoles and titles that are
 * written differently. Throws if RetroAchievements can't be reached.
 */
export async function beatTimeFrom(wikidataRaIds: number[], game: Game): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const own = await idByTitle(game);
  const ids = new Set(own ? [own, ...wikidataRaIds] : wikidataRaIds);
  const sets = await Promise.all([...ids].map(beatTimes));
  return pickBeatTime(sets.filter((s) => s !== null), game.platform);
}

export async function lookUpBeatTime(game: Game & { wikidataId: string }): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const ids = (await getPlayTimeIds([game.wikidataId])).get(game.wikidataId);
  return beatTimeFrom(ids?.raIds ?? [], game);
}
