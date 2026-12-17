import type { BeatTime } from "./gotm";
import { pickBeatTime } from "./play-time";
import { beatTimes, raConfigured } from "./retroachievements";
import { getPlayTimeIds } from "./wikidata";

/** The time to show from a game's RetroAchievements sets. Throws if RetroAchievements can't be reached. */
export async function beatTimeFrom(raIds: number[], platform: string): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const sets = await Promise.all(raIds.map(beatTimes));
  return pickBeatTime(sets.filter((s) => s !== null), platform);
}

/** How long a game takes to beat, through the RetroAchievements ids Wikidata lists for it. */
export async function lookUpBeatTime(wikidataId: string, platform: string): Promise<BeatTime | null> {
  if (!raConfigured()) return null;
  const ids = (await getPlayTimeIds([wikidataId])).get(wikidataId);
  return ids ? beatTimeFrom(ids.raIds, platform) : null;
}
