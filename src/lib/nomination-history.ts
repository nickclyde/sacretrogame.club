import type { Nomination } from "./gotm";

// Games nominated for earlier votes, counted per game. Nothing here touches the database, so the
// nominate form can use it in the browser. The query is listPastNominations in gotm-db.ts.

/** A nomination from an earlier vote, and whether it won. */
export type PastNomination = Nomination & { cycle: string; won: boolean };

export type PastGame = {
  /** The nomination the details below come from, which "Nominate again" links point at. */
  id: string;
  wikidataId: string | null;
  title: string;
  year: number | null;
  cover: Nomination["cover"];
  infoUrl: string | null;
  hltbId: number | null;
  beat: Nomination["beat"];
  /** Every version that was nominated, newest first. */
  platforms: string[];
  /** The votes it was up for, newest first, as the cycle's key and who nominated it. */
  votes: { cycle: string; nominators: string[] }[];
  /** The cycle it won, if it ever did. */
  wonCycle: string | null;
};

/** What it takes to match a game and describe its past. The nominate form gets only this much. */
export type PastSummary = Pick<PastGame, "wikidataId" | "title" | "wonCycle"> & { times: number };

type GameRef = { wikidataId: string | null; title: string };

const titleKey = (title: string) => title.trim().toLowerCase();

/**
 * The entry for a game, if it is there. The Wikidata id decides. A hand-entered title only matches
 * a Wikidata game when no other one shares it: titles lose their "(1986 video game)", so different
 * games can have the same one.
 */
export function findPast<T extends GameRef>(history: T[], game: GameRef): T | undefined {
  const key = titleKey(game.title);
  const sameTitle = history.filter((g) => titleKey(g.title) === key);
  const known = sameTitle.filter((g) => g.wikidataId);
  const byHand = sameTitle.find((g) => !g.wikidataId);
  if (game.wikidataId) {
    return history.find((g) => g.wikidataId === game.wikidataId) ?? (known.length === 0 ? byHand : undefined);
  }
  return known.length === 1 ? known[0] : byHand;
}

/** One entry per game from nominations given newest first. Most nominated first, then most recent. */
export function groupPastNominations(rows: PastNomination[]): PastGame[] {
  type Group = GameRef & { rows: PastNomination[] };
  const groups: Group[] = [];
  // Games from the search go first, so hand-entered ones can join them.
  for (const row of [...rows.filter((r) => r.wikidataId), ...rows.filter((r) => !r.wikidataId)]) {
    const group = row.wikidataId ? groups.find((g) => g.wikidataId === row.wikidataId) : findPast(groups, row);
    if (group) group.rows.push(row);
    else groups.push({ wikidataId: row.wikidataId, title: row.title, rows: [row] });
  }

  const order = new Map(rows.map((r, i) => [r.id, i]));
  return groups
    .map((g) => {
      // The newest, from the search if it ever was: those always have a link and usually box art.
      const shown = g.rows[0];
      const newest = [...g.rows].sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      const cycles = [...new Set(newest.map((r) => r.cycle))];
      const game: PastGame = {
        id: shown.id,
        wikidataId: shown.wikidataId,
        title: shown.title,
        year: shown.year,
        cover: shown.cover,
        infoUrl: shown.infoUrl,
        hltbId: g.rows.find((r) => r.hltbId)?.hltbId ?? null,
        beat: g.rows.find((r) => r.beat)?.beat ?? null,
        platforms: [...new Set(newest.map((r) => r.platform))],
        // Two versions of a game in the same vote count once.
        votes: cycles.map((cycle) => ({
          cycle,
          nominators: [...new Set(newest.filter((r) => r.cycle === cycle).map((r) => r.nominator))],
        })),
        wonCycle: newest.find((r) => r.won)?.cycle ?? null,
      };
      return { game, at: order.get(newest[0].id)! };
    })
    .sort((a, b) => b.game.votes.length - a.game.votes.length || a.at - b.at)
    .map(({ game }) => game);
}

export function summarize(g: PastGame): PastSummary {
  return { wikidataId: g.wikidataId, title: g.title, wonCycle: g.wonCycle, times: g.votes.length };
}

/** "once", "twice", or "3 times". */
export function timesText(n: number) {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

/** The note next to a game that has come up before. */
export function pastLabel(g: Pick<PastSummary, "times" | "wonCycle">): string {
  return g.wonCycle ? "Already a game of the month" : `Nominated ${timesText(g.times)} before`;
}

/** Opens the nominate form with a past nomination's game filled in. */
export function nominateAgainPath(id: string) {
  return `/game-of-the-month?nominate=${encodeURIComponent(id)}#nominate`;
}
