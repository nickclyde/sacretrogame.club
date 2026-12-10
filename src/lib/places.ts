import { PENDING_MAX, TIP_MAX, type Category } from "@/data/places";
import { sql } from "./db";

// The Sacramento retro map. Members suggest places and a host approves each one before it shows.
// Tips are for everyone to read, but who wrote them is for signed-in members: whatever a page
// renders goes through forViewer, which drops the names for a visitor.

export type Tip = { userId: string; name: string; body: string };

export type Place = {
  id: string;
  /** Who suggested it, unless their account is gone. */
  userId: string | null;
  suggestedBy: string | null;
  name: string;
  category: Category;
  address: string;
  lat: number;
  lng: number;
  url: string | null;
  /** False while it waits for a host. */
  approved: boolean;
  tips: Tip[];
};

export type NewPlace = Pick<Place, "name" | "category" | "address" | "lat" | "lng" | "url">;

/** A tip as it is stored: one line, trimmed, or null when there is nothing to say. */
export function cleanTip(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, TIP_MAX) || null;
}

type Row = {
  id: string;
  user_id: string | null;
  display_name: string | null;
  name: string;
  category: Category;
  address: string;
  lat: number;
  lng: number;
  url: string | null;
  approved_at: unknown;
};

const fromRow = (r: Row, tips: Tip[] = []): Place => ({
  id: r.id,
  userId: r.user_id,
  suggestedBy: r.display_name || null,
  name: r.name,
  category: r.category,
  address: r.address,
  lat: Number(r.lat),
  lng: Number(r.lng),
  url: r.url,
  approved: r.approved_at !== null,
  tips,
});

/** Every approved place by name, each with its tips in the order they were first left. */
export async function listPlaces(): Promise<Place[]> {
  const [rows, tips] = await Promise.all([
    sql<Row>`
      select p.*, u.display_name from places p left join users u on u.id = p.user_id
      where p.removed_at is null and p.approved_at is not null
      order by lower(p.name), p.id`,
    sql<{ place_id: string; user_id: string; display_name: string; body: string }>`
      select t.place_id, t.user_id, u.display_name, t.body
      from place_tips t join users u on u.id = t.user_id
      where t.removed_at is null
      order by t.created_at, t.user_id`,
  ]);
  return rows.map((r) =>
    fromRow(r, tips.filter((t) => t.place_id === r.id).map((t) => ({ userId: t.user_id, name: t.display_name, body: t.body }))),
  );
}

/** Suggestions waiting for a host, oldest first. With a member's id, only their own. */
export async function listPending(userId: string | null = null): Promise<Place[]> {
  const rows = await sql<Row>`
    select p.*, u.display_name from places p left join users u on u.id = p.user_id
    where p.removed_at is null and p.approved_at is null
      and (${userId}::uuid is null or p.user_id = ${userId}::uuid)
    order by p.created_at, p.id`;
  return rows.map((r) => fromRow(r));
}

/** A place that hasn't been removed, approved or not, without its tips. */
export async function getPlace(id: string): Promise<Place | null> {
  const [row] = await sql<Row>`
    select p.*, u.display_name from places p left join users u on u.id = p.user_id
    where p.id = ${id} and p.removed_at is null`;
  return row ? fromRow(row) : null;
}

export type AddPlaceResult = { place: Place } | { error: "limit" } | { error: "duplicate"; approved: boolean };

/**
 * Adds a place. A host's own are approved on the spot; a member's wait for a host, and each
 * member can have only a few waiting at once.
 */
export async function addPlace(userId: string, p: NewPlace, approved: boolean): Promise<AddPlaceResult> {
  const duplicate = async (): Promise<AddPlaceResult | null> => {
    const [dup] = await sql<{ approved_at: unknown }>`
      select approved_at from places
      where removed_at is null and lower(name) = lower(${p.name}) and address = ${p.address}`;
    return dup ? { error: "duplicate", approved: dup.approved_at !== null } : null;
  };
  const dup = await duplicate();
  if (dup) return dup;

  let rows: { id: string }[];
  try {
    rows = await sql<{ id: string }>`
      insert into places (user_id, name, category, address, lat, lng, url, approved_at)
      select ${userId}, ${p.name}, ${p.category}, ${p.address}, ${p.lat}, ${p.lng}, ${p.url},
             case when ${approved}::boolean then now() end
      where ${approved}::boolean or (select count(*) from places
             where user_id = ${userId} and approved_at is null and removed_at is null) < ${PENDING_MAX}
      returning id`;
  } catch (e) {
    // Someone else suggested the same place a moment earlier.
    if ((e as { code?: string }).code === "23505") return (await duplicate()) ?? { error: "duplicate", approved: false };
    throw e;
  }
  if (!rows[0]) return { error: "limit" };
  return { place: (await getPlace(rows[0].id))! };
}

/** A host lets a suggestion onto the map. False if it was already approved or is gone. */
export async function approvePlace(id: string) {
  const rows = await sql`
    update places set approved_at = now()
    where id = ${id} and approved_at is null and removed_at is null
    returning id`;
  return rows.length > 0;
}

/**
 * A host corrects a place, waiting or on the map. Its tips, its approval, who suggested it, and
 * its Discord claim stay as they were.
 */
export async function updatePlace(id: string, p: NewPlace): Promise<"ok" | "duplicate" | "gone"> {
  const [dup] = await sql`
    select 1 from places
    where id <> ${id} and removed_at is null and lower(name) = lower(${p.name}) and address = ${p.address}`;
  if (dup) return "duplicate";
  try {
    const rows = await sql`
      update places
      set name = ${p.name}, category = ${p.category}, address = ${p.address}, lat = ${p.lat}, lng = ${p.lng}, url = ${p.url}
      where id = ${id} and removed_at is null
      returning id`;
    return rows.length > 0 ? "ok" : "gone";
  } catch (e) {
    // Another place took the name and address a moment earlier.
    if ((e as { code?: string }).code === "23505") return "duplicate";
    throw e;
  }
}

/**
 * Takes a place off the map. Hosts can remove any place; a member can withdraw their own
 * suggestion while it is still waiting for a host.
 */
export async function removePlace(id: string, by: { id: string; isAdmin: boolean }) {
  const rows = by.isAdmin
    ? await sql`update places set removed_at = now() where id = ${id} and removed_at is null returning id`
    : await sql`
        update places set removed_at = now()
        where id = ${id} and user_id = ${by.id} and approved_at is null and removed_at is null
        returning id`;
  return rows.length > 0;
}

/** Claims the Discord post about a newly approved place. Only the first call for a place gets true. */
export async function claimPlacePost(id: string) {
  const rows = await sql`
    update places set announced_at = now()
    where id = ${id} and announced_at is null and approved_at is not null and removed_at is null
    returning id`;
  return rows.length > 0;
}

/** Saves a member's tip for a place on the map, replacing their earlier one. False if the place isn't on the map. */
export async function saveTip(placeId: string, userId: string, body: string) {
  const rows = await sql`
    insert into place_tips (place_id, user_id, body)
    select ${placeId}, ${userId}, ${body}
    where exists (select 1 from places where id = ${placeId} and approved_at is not null and removed_at is null)
    on conflict (place_id, user_id) do update set
      body = excluded.body,
      removed_at = null,
      updated_at = now(),
      -- A tip that comes back after being cleared goes to the end of the list.
      created_at = case when place_tips.removed_at is null then place_tips.created_at else now() end
    returning place_id`;
  return rows.length > 0;
}

/**
 * Takes a tip down: the member's own, or any tip when a host does it. The row stays, so a
 * Discord post that already went out isn't repeated.
 */
export async function clearTip(placeId: string, userId: string) {
  const rows = await sql`
    update place_tips set removed_at = now(), updated_at = now()
    where place_id = ${placeId} and user_id = ${userId} and removed_at is null
    returning place_id`;
  return rows.length > 0;
}

/**
 * Claims the Discord post about a member's tip, and returns the tip to post. Only the first
 * call for a member and place gets one, so edits and second thoughts never repost.
 */
export async function claimTipPost(placeId: string, userId: string): Promise<string | null> {
  const [row] = await sql<{ body: string }>`
    update place_tips set announced_at = now()
    where place_id = ${placeId} and user_id = ${userId} and announced_at is null and removed_at is null
    returning body`;
  return row?.body ?? null;
}

export type ShownTip = {
  body: string;
  /** Null for a visitor. */
  name: string | null;
  /** Only hosts get this, to take a tip down. */
  userId: string | null;
};

export type ShownPlace = Omit<Place, "userId" | "suggestedBy" | "tips"> & {
  /** Null for a visitor. */
  suggestedBy: string | null;
  /** The viewer suggested it. */
  mine: boolean;
  tips: ShownTip[];
  /** The viewer's own tip, to fill their form. */
  myTip: string | null;
};

type Viewer = { id: string; isAdmin: boolean } | null;

/**
 * What a page may render for this viewer. Everyone gets the places and what the tips say. Only
 * a signed-in member gets who wrote a tip or suggested a place. The map is a client component
 * and its props end up in the page's HTML, so everything handed to it comes through here.
 */
export function forViewer(places: Place[], viewer: Viewer): ShownPlace[] {
  return places.map(({ userId, suggestedBy, tips, ...place }) => ({
    ...place,
    suggestedBy: viewer ? suggestedBy : null,
    mine: viewer !== null && userId === viewer.id,
    tips: tips.map((t) => ({
      body: t.body,
      name: viewer ? t.name : null,
      userId: viewer?.isAdmin ? t.userId : null,
    })),
    myTip: (viewer && tips.find((t) => t.userId === viewer.id)?.body) || null,
  }));
}
