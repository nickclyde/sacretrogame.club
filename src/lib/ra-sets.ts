import { findByTitle, isExtra, isPlatform } from "./play-time";
import { raConfigured, raConsoles, raGameList } from "./retroachievements";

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

/**
 * The RetroAchievements sets for a nominated game. The one with its title on the nominated console
 * comes first, because Wikidata is missing the ids of many games. The ids Wikidata does have cover
 * other consoles and titles that are written differently, but some point at a bonus set, which
 * doesn't count as the game. Throws if RetroAchievements can't be reached.
 */
export async function raSetIds(game: { title: string; platform: string }, fromWikidata: number[]): Promise<number[]> {
  if (!raConfigured()) return fromWikidata;
  const raConsole = (await once("consoles", raConsoles)).find((c) => isPlatform(c.name, game.platform));
  if (!raConsole) return fromWikidata;
  const listed = await once(`games:${raConsole.id}`, () => raGameList(raConsole.id));
  const own = findByTitle(listed, game.title);
  const extras = new Set(listed.filter(isExtra).map((g) => g.id));
  const others = fromWikidata.filter((id) => !extras.has(id));
  return [...new Set(own ? [own, ...others] : others)];
}
