import { BRINGING_MAX, type Answer } from "@/data/rsvp";
import { sql } from "./db";

// Who is coming to each meetup and what they're bringing. An RSVP belongs to one meetup, keyed
// by its month. Names are for signed-in members: anything shown to everyone goes through
// rsvpSummary, which carries none.

export type Rsvp = { userId: string; name: string; answer: Answer; bringing: string | null };

/** What anyone may see: how many are coming, and what will be on the tables, without names. */
export type RsvpSummary = { going: number; maybe: number; gear: string[] };

/** A note as it is stored: one line, trimmed, or null when there is nothing to say. */
export function cleanBringing(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, BRINGING_MAX) || null;
}

type Row = { user_id: string; display_name: string; answer: Answer; bringing: string | null };

const fromRow = (r: Row): Rsvp => ({ userId: r.user_id, name: r.display_name, answer: r.answer, bringing: r.bringing });

/** Everyone who answered for a meetup, in the order they first did. */
export async function listRsvps(month: string): Promise<Rsvp[]> {
  const rows = await sql<Row>`
    select r.user_id, u.display_name, r.answer, r.bringing
    from rsvps r join users u on u.id = r.user_id
    where r.month = ${month} and r.removed_at is null
    order by r.created_at, r.user_id`;
  return rows.map(fromRow);
}

/** Saves a member's answer for a meetup, replacing any earlier one. Saying no drops the note. */
export async function saveRsvp(month: string, userId: string, answer: Answer, bringing: string | null) {
  const note = answer === "no" ? null : cleanBringing(bringing);
  await sql`
    insert into rsvps (month, user_id, answer, bringing) values (${month}, ${userId}, ${answer}, ${note})
    on conflict (month, user_id) do update set
      answer = excluded.answer,
      bringing = excluded.bringing,
      removed_at = null,
      updated_at = now(),
      -- Coming back after clearing goes to the end of the list.
      created_at = case when rsvps.removed_at is null then rsvps.created_at else now() end`;
}

/** Takes a member's answer back. The row stays, so a Discord post that already went out isn't repeated. */
export async function clearRsvp(month: string, userId: string) {
  await sql`
    update rsvps set removed_at = now(), bringing = null, updated_at = now()
    where month = ${month} and user_id = ${userId} and removed_at is null`;
}

/** Lets a host take down someone's note. Their answer stays. */
export async function removeBringing(month: string, userId: string) {
  const rows = await sql`
    update rsvps set bringing = null, updated_at = now()
    where month = ${month} and user_id = ${userId} and bringing is not null
    returning user_id`;
  return rows.length > 0;
}

/**
 * Claims the Discord post about what a member is bringing, and returns the note to post. Only
 * the first call for a member and meetup gets one, and only once they're going with a note, so
 * a "maybe" that later firms up still gets its post.
 */
export async function claimBringingPost(month: string, userId: string): Promise<string | null> {
  const [row] = await sql<{ bringing: string }>`
    update rsvps set announced_at = now()
    where month = ${month} and user_id = ${userId} and announced_at is null
      and answer = 'going' and bringing is not null and removed_at is null
    returning bringing`;
  return row?.bringing ?? null;
}

/** The headcount and gear list with no names. Gear counts only from members who are going. */
export function rsvpSummary(rsvps: Pick<Rsvp, "answer" | "bringing">[]): RsvpSummary {
  const going = rsvps.filter((r) => r.answer === "going");
  return {
    going: going.length,
    maybe: rsvps.filter((r) => r.answer === "maybe").length,
    gear: going.flatMap((r) => (r.bringing ? [r.bringing] : [])),
  };
}

/** "6 going, 2 maybe", or null when nobody has said they might come. */
export function headcount(s: Pick<RsvpSummary, "going" | "maybe">) {
  if (s.going === 0 && s.maybe === 0) return null;
  return [s.going > 0 && `${s.going} going`, s.maybe > 0 && `${s.maybe} maybe`].filter(Boolean).join(", ");
}
