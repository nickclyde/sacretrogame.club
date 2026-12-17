import type { BeatTime } from "./gotm";
import { pickBeatTime } from "./play-time";
import { raSetIds } from "./ra-sets";
import { beatTimes, raConfigured } from "./retroachievements";
import { getPlayTimeIds } from "./wikidata";

type Game = { title: string; platform: string };

/** How long a game takes to beat. Throws if RetroAchievements can't be reached. */
export async function beatTimeFrom(wikidataRaIds: number[], game: Game): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const sets = await Promise.all((await raSetIds(game, wikidataRaIds)).map(beatTimes));
  return pickBeatTime(sets.filter((s) => s !== null), game.platform);
}

export async function lookUpBeatTime(game: Game & { wikidataId: string }): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const ids = (await getPlayTimeIds([game.wikidataId])).get(game.wikidataId);
  return beatTimeFrom(ids?.raIds ?? [], game);
}
