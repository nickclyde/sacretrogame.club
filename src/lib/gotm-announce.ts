import { after } from "next/server";
import { votingMail } from "./club-mail";
import { announceGotm, votingOpenMessage, winnerMessage } from "./discord";
import { gotmResults, type Cycle, type Nomination } from "./gotm";
import { claimAnnouncement, listGameBallots, listNominations, setRaGameIds, storedWinner } from "./gotm-db";
import { raSetIds } from "./ra-sets";
import { emailSubscribers } from "./subscribers";
import { getRetroAchievementsIds } from "./wikidata";

/**
 * Posts "voting is open" and the winner to Discord the first time any request notices those
 * moments have passed. There is no scheduler: during the meetup the live page refreshes every
 * few seconds, so these go out within moments. Members who asked for email hear that voting is
 * open at the same time, and the winner the next day (see mail-schedule.ts).
 */
export async function syncCycle(cycle: Cycle) {
  if (cycle.phase !== "nominating" && (await claimAnnouncement(cycle.key, "opened"))) {
    const count = (await listNominations(cycle.key)).length;
    after(() => announceGotm(votingOpenMessage(cycle, count)));
    // Not worth an email if nobody noticed until the vote was over, or there is nothing to rank.
    if (cycle.phase === "voting" && count > 0) {
      after(() => emailSubscribers(`voting:${cycle.key}`, () => votingMail(cycle, count)));
    }
  }
  if (cycle.phase === "closed") await settle(cycle.key);
}

/** Records (and announces, once) the winner of a cycle whose vote has closed. */
export async function settle(key: string): Promise<Nomination | null> {
  const stored = await storedWinner(key);
  if (stored.settled) return stored.winner;
  const nominations = await listNominations(key);
  const ballots = await listGameBallots(key);
  const { result } = gotmResults(nominations, ballots.map((b) => b.ranking));
  const winner = nominations.find((n) => n.id === result.winner) ?? null;
  if ((await claimAnnouncement(key, "winner", winner?.id ?? null)) && winner) {
    after(() => announceGotm(winnerMessage(key, winner, result)));
    after(() => storeRaGameIds(key, winner));
  }
  return winner;
}

/**
 * Looks up the winner's RetroAchievements sets, so members' awards count on the leaderboard. This
 * runs once per vote, so if one source is down, whatever the other one knows is kept.
 */
export async function storeRaGameIds(key: string, winner: Pick<Nomination, "wikidataId" | "title" | "platform">) {
  const fromWikidata = winner.wikidataId
    ? await getRetroAchievementsIds(winner.wikidataId).catch((e) => {
        console.error("Couldn't look up RetroAchievements ids on Wikidata", e);
        return [];
      })
    : [];
  const ids = await raSetIds(winner, fromWikidata).catch((e) => {
    console.error("Couldn't look up the winner on RetroAchievements", e);
    return fromWikidata;
  });
  if (ids.length) await setRaGameIds(key, ids, { onlyIfUnset: true });
}
