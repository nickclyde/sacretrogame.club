import { DESCRIPTION_MAX, NOMINATIONS_PER_PERSON } from "@/data/gotm";
import { sql } from "./db";
import { gotmCycle, type BeatTime, type Cycle, type Nomination } from "./gotm";
import { groupPastNominations, type PastGame } from "./nomination-history";

const toDate = (v: unknown) => (v ? new Date(v as string) : null);

/** The current cycle, with any open or close times an admin set. */
export async function currentCycle(now = new Date()): Promise<Cycle> {
  const base = gotmCycle(now);
  const [row] = await sql<{ vote_opens_at: unknown; vote_closes_at: unknown }>`
    select vote_opens_at, vote_closes_at from gotm_cycles where key = ${base.key}`;
  return row ? gotmCycle(now, { voteOpensAt: toDate(row.vote_opens_at), voteClosesAt: toDate(row.vote_closes_at) }) : base;
}

export async function setVoteTimes(key: string, times: { opensAt?: Date | null; closesAt?: Date | null }) {
  const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
  await sql`insert into gotm_cycles (key) values (${key}) on conflict do nothing`;
  if (times.opensAt !== undefined) await sql`update gotm_cycles set vote_opens_at = ${iso(times.opensAt)} where key = ${key}`;
  if (times.closesAt !== undefined) await sql`update gotm_cycles set vote_closes_at = ${iso(times.closesAt)} where key = ${key}`;
}

/**
 * Back to the regular schedule. Also forgets that voting was announced and any recorded winner,
 * so the vote is announced and counted again when it opens for real.
 */
export async function resetVoteTimes(key: string) {
  await sql`
    update gotm_cycles
    set vote_opens_at = null, vote_closes_at = null, opened_announced_at = null, winner_announced_at = null,
        winner_nomination_id = null, ra_game_ids = null, how_to_play = null, how_to_play_draft = null, description = null
    where key = ${key}`;
}

/** A host's "how to play" guide for a month's game, if one was saved. */
export async function getHowToPlay(key: string): Promise<string | null> {
  const [row] = await sql<{ how_to_play: string | null }>`select how_to_play from gotm_cycles where key = ${key}`;
  return row?.how_to_play ?? null;
}

/** Where a month's guide stands: the one a host saved, and a draft a host's script handed in. */
export async function getGuideState(key: string): Promise<{ saved: string | null; draft: string | null; raGameIds: number[] }> {
  const [row] = await sql<{ how_to_play: string | null; how_to_play_draft: string | null; ra_game_ids: number[] | null }>`
    select how_to_play, how_to_play_draft, ra_game_ids from gotm_cycles where key = ${key}`;
  return { saved: row?.how_to_play ?? null, draft: row?.how_to_play_draft ?? null, raGameIds: row?.ra_game_ids ?? [] };
}

/**
 * Keeps a draft guide for a host to review. Only the first one for a month is kept, and none
 * once a host has saved a guide. Returns whether this one was.
 */
export async function saveHowToPlayDraft(key: string, text: string): Promise<boolean> {
  const rows = await sql`
    update gotm_cycles set how_to_play_draft = ${text.trim()}
    where key = ${key} and how_to_play_draft is null and how_to_play is null
    returning key`;
  return rows.length > 0;
}

/** Saves the guide for a month whose vote has been settled. An empty guide clears it. */
export async function setHowToPlay(key: string, text: string) {
  await sql`update gotm_cycles set how_to_play = ${text.trim() || null} where key = ${key}`;
}

/** A host's short description of a month's game, for the homepage card. */
export async function getDescription(key: string): Promise<string | null> {
  const [row] = await sql<{ description: string | null }>`select description from gotm_cycles where key = ${key}`;
  return row?.description ?? null;
}

/** Saves it as one paragraph. An empty one clears it. Hand-written picks have no row yet, hence the insert. */
export async function setDescription(key: string, text: string) {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, DESCRIPTION_MAX) || null;
  await sql`
    insert into gotm_cycles (key, description) values (${key}, ${clean})
    on conflict (key) do update set description = excluded.description`;
}

/**
 * The RetroAchievements games whose awards count for a month. A host can set them any time;
 * the ids Wikidata lists for the winner are stored only if nothing is set yet.
 */
export async function setRaGameIds(key: string, ids: number[], opts: { onlyIfUnset?: boolean } = {}) {
  const json = JSON.stringify(ids);
  if (opts.onlyIfUnset) {
    await sql`
      insert into gotm_cycles (key, ra_game_ids) values (${key}, ${json})
      on conflict (key) do update set ra_game_ids = excluded.ra_game_ids where gotm_cycles.ra_game_ids is null`;
    return;
  }
  await sql`
    insert into gotm_cycles (key, ra_game_ids) values (${key}, ${json})
    on conflict (key) do update set ra_game_ids = excluded.ra_game_ids`;
  // Check everyone's awards against the new list on the next page load.
  await sql`update users set ra_synced_at = null where ra_ulid is not null`;
}

type NominationRow = {
  id: string;
  user_id: string;
  display_name: string;
  wikidata_id: string | null;
  title: string;
  platform: string;
  year: number | null;
  cover_url: string | null;
  cover_width: number | null;
  cover_height: number | null;
  info_url: string | null;
  pitch: string | null;
  hltb_id: number | null;
  beat_seconds: number | null;
  beat_console: string | null;
};

function fromRow(r: NominationRow): Nomination {
  return {
    id: r.id,
    userId: r.user_id,
    nominator: r.display_name,
    wikidataId: r.wikidata_id,
    title: r.title,
    platform: r.platform,
    year: r.year,
    cover: r.cover_url ? { src: r.cover_url, width: r.cover_width!, height: r.cover_height! } : null,
    infoUrl: r.info_url,
    pitch: r.pitch,
    hltbId: r.hltb_id,
    beat: r.beat_seconds ? { seconds: r.beat_seconds, console: r.beat_console } : null,
  };
}

/** Standing nominations in the order they were made. */
export async function listNominations(cycle: string): Promise<Nomination[]> {
  const rows = await sql<NominationRow>`
    select n.*, u.display_name from nominations n join users u on u.id = n.user_id
    where n.cycle = ${cycle} and n.removed_at is null
    order by n.created_at, n.id`;
  return rows.map(fromRow);
}

/** Games nominated in the cycles before this one, with how often. Withdrawn and removed ones don't count. */
export async function listPastNominations(before: string): Promise<PastGame[]> {
  const rows = await sql<NominationRow & { cycle: string; won: boolean }>`
    select n.*, u.display_name, c.winner_nomination_id is not null as won
    from nominations n
    join users u on u.id = n.user_id
    left join gotm_cycles c on c.key = n.cycle and c.winner_nomination_id = n.id
    where n.cycle < ${before} and n.removed_at is null
    order by n.cycle desc, n.created_at desc, n.id`;
  return groupPastNominations(rows.map((r) => ({ ...fromRow(r), cycle: r.cycle, won: r.won })));
}

export type NewNomination = Omit<Nomination, "id" | "userId" | "nominator" | "beat">;

export type AddResult = { nomination: Nomination } | { error: "limit" } | { error: "duplicate"; by: string };

export async function addNomination(cycle: string, userId: string, n: NewNomination): Promise<AddResult> {
  const duplicate = async (): Promise<AddResult | null> => {
    const [dup] = await sql<{ display_name: string }>`
      select u.display_name from nominations n join users u on u.id = n.user_id
      where n.cycle = ${cycle} and n.removed_at is null
        and (n.wikidata_id = ${n.wikidataId} or (lower(n.title) = lower(${n.title}) and n.platform = ${n.platform}))`;
    return dup ? { error: "duplicate", by: dup.display_name } : null;
  };
  const dup = await duplicate();
  if (dup) return dup;

  let rows: { id: string }[];
  try {
    rows = await sql<{ id: string }>`
      insert into nominations (cycle, user_id, wikidata_id, title, platform, year, cover_url, cover_width, cover_height, info_url, pitch, hltb_id)
      select ${cycle}, ${userId}, ${n.wikidataId}, ${n.title}, ${n.platform}, ${n.year}, ${n.cover?.src ?? null}, ${n.cover?.width ?? null}, ${n.cover?.height ?? null}, ${n.infoUrl}, ${n.pitch}, ${n.hltbId}
      where (select count(*) from nominations
             where cycle = ${cycle} and user_id = ${userId} and removed_at is null) < ${NOMINATIONS_PER_PERSON}
      returning id`;
  } catch (e) {
    // Someone else nominated the same game a moment earlier.
    if ((e as { code?: string }).code === "23505") return (await duplicate()) ?? { error: "duplicate", by: "someone" };
    throw e;
  }
  if (!rows[0]) return { error: "limit" };
  const nomination = (await listNominations(cycle)).find((x) => x.id === rows[0].id)!;
  return { nomination };
}

/** Records how long a nominated game takes to beat. */
export async function setBeatTime(id: string, beat: BeatTime) {
  await sql`update nominations set beat_seconds = ${beat.seconds}, beat_console = ${beat.console} where id = ${id}`;
}

/**
 * Takes a nomination off the ballot. People can withdraw their own until voting opens;
 * admins can remove any nomination at any time.
 */
export async function removeNomination(id: string, by: { id: string; isAdmin: boolean }, cycle: Cycle) {
  const rows = by.isAdmin
    ? await sql`update nominations set removed_at = now() where id = ${id} and removed_at is null returning id`
    : cycle.phase === "nominating"
      ? await sql`
          update nominations set removed_at = now()
          where id = ${id} and user_id = ${by.id} and cycle = ${cycle.key} and removed_at is null
          returning id`
      : [];
  return rows.length > 0;
}

export async function getGameBallot(cycle: string, userId: string): Promise<string[] | null> {
  const [row] = await sql<{ ranking: string[] }>`
    select ranking from game_ballots where cycle = ${cycle} and user_id = ${userId}`;
  return row?.ranking ?? null;
}

export async function saveGameBallot(cycle: string, userId: string, ranking: string[]) {
  await sql`
    insert into game_ballots (cycle, user_id, ranking) values (${cycle}, ${userId}, ${JSON.stringify(ranking)})
    on conflict (cycle, user_id) do update set ranking = excluded.ranking, updated_at = now()`;
}

/** Every ballot for a cycle with the voter's name, oldest first. Rankings are never shown. */
export async function listGameBallots(cycle: string): Promise<{ name: string; ranking: string[] }[]> {
  return sql<{ name: string; ranking: string[] }>`
    select u.display_name as name, b.ranking from game_ballots b join users u on u.id = b.user_id
    where b.cycle = ${cycle} order by b.created_at`;
}

/**
 * Marks a cycle's "voting is open" or "we have a winner" moment as announced. Only the first
 * caller gets true, so each Discord post goes out once however many requests notice the moment.
 */
export async function claimAnnouncement(key: string, kind: "opened" | "winner", winnerId: string | null = null) {
  const rows =
    kind === "opened"
      ? await sql`
          insert into gotm_cycles (key, opened_announced_at) values (${key}, now())
          on conflict (key) do update set opened_announced_at = now() where gotm_cycles.opened_announced_at is null
          returning key`
      : await sql`
          insert into gotm_cycles (key, winner_announced_at, winner_nomination_id) values (${key}, now(), ${winnerId})
          on conflict (key) do update set winner_announced_at = now(), winner_nomination_id = ${winnerId}
          where gotm_cycles.winner_announced_at is null
          returning key`;
  return rows.length > 0;
}

/** The winner recorded when a cycle's vote was settled, if it has been. */
export async function storedWinner(key: string): Promise<{ settled: boolean; winner: Nomination | null }> {
  const [row] = await sql<{ winner_announced_at: unknown; winner_nomination_id: string | null }>`
    select winner_announced_at, winner_nomination_id from gotm_cycles where key = ${key}`;
  if (!row?.winner_announced_at) return { settled: false, winner: null };
  if (!row.winner_nomination_id) return { settled: true, winner: null };
  const [n] = await sql<NominationRow>`
    select n.*, u.display_name from nominations n join users u on u.id = n.user_id
    where n.id = ${row.winner_nomination_id}`;
  return { settled: true, winner: n ? fromRow(n) : null };
}
