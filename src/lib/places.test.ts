import { beforeEach, describe, expect, it } from "vitest";
import { PENDING_MAX } from "@/data/places";
import { signInWith } from "./auth/users";
import { resetDevDb } from "./db";
import {
  addPlace, approvePlace, claimPlacePost, claimTipPost, cleanTip, clearTip, forViewer, getPlace,
  listPending, listPlaces, removePlace, saveTip, updatePlace, type NewPlace,
} from "./places";

async function user(name: string) {
  const r = await signInWith({ provider: "discord", subject: name, email: null, displayName: name }, null);
  if (!("userId" in r)) throw new Error("sign-in failed");
  return r.userId;
}

const spot = (name: string, over: Partial<NewPlace> = {}): NewPlace => ({
  name, category: "store", address: `${name.length} J St, Sacramento, CA 95814`, lat: 38.58, lng: -121.49, url: null, ...over,
});

async function add(userId: string, p: NewPlace, approved = false) {
  const r = await addPlace(userId, p, approved);
  if (!("place" in r)) throw new Error(`not added: ${r.error}`);
  return r.place;
}

// PGlite's clock ticks in milliseconds, so two saves in a row can land on the same instant.
const tick = () => new Promise((done) => setTimeout(done, 5));

beforeEach(() => {
  resetDevDb();
});

describe("suggesting a place", () => {
  it("keeps a member's suggestion off the map until a host approves it", async () => {
    const ana = await user("Ana");
    const place = await add(ana, spot("Pixel Palace", { category: "arcade", url: "https://example.com/" }));
    expect(place).toMatchObject({ name: "Pixel Palace", category: "arcade", suggestedBy: "Ana", approved: false, lat: 38.58, lng: -121.49 });
    expect(await listPlaces()).toEqual([]);
    expect((await listPending()).map((p) => p.name)).toEqual(["Pixel Palace"]);

    expect(await approvePlace(place.id)).toBe(true);
    expect(await approvePlace(place.id)).toBe(false);
    expect(await listPlaces()).toMatchObject([{ id: place.id, approved: true, url: "https://example.com/", tips: [] }]);
    expect(await listPending()).toEqual([]);
  });

  it("puts a host's own place straight on the map, in name order", async () => {
    const host = await user("Host");
    await add(host, spot("Warp Zone"), true);
    await add(host, spot("arcade alley"), true);
    expect((await listPlaces()).map((p) => p.name)).toEqual(["arcade alley", "Warp Zone"]);
  });

  it("turns away a place that is already there, until it is removed", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const first = await add(ana, spot("Pixel Palace"));
    expect(await addPlace(bo, spot("pixel palace"), false)).toEqual({ error: "duplicate", approved: false });
    await approvePlace(first.id);
    expect(await addPlace(bo, spot("PIXEL PALACE"), false)).toEqual({ error: "duplicate", approved: true });
    // The same name at another address is a second branch.
    await add(bo, spot("Pixel Palace", { address: "1 Main St, Roseville, CA 95678" }));
    await removePlace(first.id, { id: bo, isAdmin: true });
    await add(bo, spot("Pixel Palace"));
  });

  it("caps how many suggestions a member has waiting, but not a host's", async () => {
    const ana = await user("Ana");
    const host = await user("Host");
    const waiting = [];
    for (let i = 0; i < PENDING_MAX; i++) waiting.push(await add(ana, spot(`Shop ${"x".repeat(i)}`)));
    expect(await addPlace(ana, spot("One more shop"), false)).toEqual({ error: "limit" });
    expect((await listPending(ana)).length).toBe(PENDING_MAX);
    expect(await listPending(host)).toEqual([]);
    await approvePlace(waiting[0].id);
    await add(ana, spot("One more shop"));
    for (let i = 0; i < PENDING_MAX + 2; i++) await add(host, spot(`Host shop ${"x".repeat(i)}`), true);
  });
});

describe("removePlace", () => {
  it("lets a member withdraw only their own suggestion, and only while it waits", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const waiting = await add(ana, spot("Pixel Palace"));
    expect(await removePlace(waiting.id, { id: bo, isAdmin: false })).toBe(false);
    expect(await removePlace(waiting.id, { id: ana, isAdmin: false })).toBe(true);
    expect(await getPlace(waiting.id)).toBeNull();

    const live = await add(ana, spot("Warp Zone"));
    await approvePlace(live.id);
    expect(await removePlace(live.id, { id: ana, isAdmin: false })).toBe(false);
    expect(await removePlace(live.id, { id: bo, isAdmin: true })).toBe(true);
    expect(await listPlaces()).toEqual([]);
  });
});

describe("updatePlace", () => {
  it("corrects a place and keeps its tips, its approval, and who suggested it", async () => {
    const [ana, bo] = [await user("Ana"), await user("Bo")];
    const place = await add(ana, spot("Pixle Palace"), true);
    await saveTip(place.id, bo, "Bring quarters");
    const fixed = { name: "Pixel Palace", category: "arcade", address: "908 K St, Sacramento, CA 95814", lat: 38.5, lng: -121.4, url: "https://example.com/" } as const;
    expect(await updatePlace(place.id, fixed)).toBe("ok");
    const [after] = await listPlaces();
    expect(after).toMatchObject({ ...fixed, id: place.id, suggestedBy: "Ana", approved: true });
    expect(after.tips.map((t) => t.body)).toEqual(["Bring quarters"]);
    // An edit is not news: the Discord post is still there to claim once, and only once.
    expect(await claimPlacePost(place.id)).toBe(true);
    expect(await updatePlace(place.id, { ...fixed, name: "Pixel Palace Arcade" })).toBe("ok");
    expect(await claimPlacePost(place.id)).toBe(false);
  });

  it("leaves a waiting suggestion waiting", async () => {
    const ana = await user("Ana");
    const waiting = await add(ana, spot("Pixel Palace"));
    expect(await updatePlace(waiting.id, spot("Pixel Palace", { category: "repair" }))).toBe("ok");
    expect(await listPlaces()).toEqual([]);
    expect((await listPending())[0]).toMatchObject({ category: "repair", approved: false });
  });

  it("won't turn a place into a copy of another, or touch one that was removed", async () => {
    const ana = await user("Ana");
    const first = await add(ana, spot("Pixel Palace"), true);
    const second = await add(ana, spot("Game Garage"), true);
    expect(await updatePlace(second.id, spot("pixel palace"))).toBe("duplicate");
    // Saving a place unchanged, or only changing the case of its own name, is fine.
    expect(await updatePlace(first.id, spot("Pixel Palace"))).toBe("ok");
    expect(await updatePlace(first.id, { ...spot("Pixel Palace"), name: "PIXEL PALACE" })).toBe("ok");
    await removePlace(second.id, { id: ana, isAdmin: true });
    expect(await updatePlace(second.id, spot("Game Garage"))).toBe("gone");
  });
});

describe("tips", () => {
  it("keeps one tip per member and place, in the order they were first left", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const place = await add(ana, spot("Pixel Palace"), true);
    expect(await saveTip(place.id, ana, "Ask about the back room")).toBe(true);
    await tick();
    expect(await saveTip(place.id, bo, "Cash only")).toBe(true);
    expect(await saveTip(place.id, ana, "The back room has the imports")).toBe(true);
    expect((await listPlaces())[0].tips).toEqual([
      { userId: ana, name: "Ana", body: "The back room has the imports" },
      { userId: bo, name: "Bo", body: "Cash only" },
    ]);

    expect(await clearTip(place.id, ana)).toBe(true);
    expect(await clearTip(place.id, ana)).toBe(false);
    await tick();
    await saveTip(place.id, ana, "Back again");
    expect((await listPlaces())[0].tips.map((t) => t.name)).toEqual(["Bo", "Ana"]);
  });

  it("takes tips only for places on the map", async () => {
    const ana = await user("Ana");
    const waiting = await add(ana, spot("Pixel Palace"));
    expect(await saveTip(waiting.id, ana, "Soon")).toBe(false);
    await approvePlace(waiting.id);
    expect(await saveTip(waiting.id, ana, "Now")).toBe(true);
    await removePlace(waiting.id, { id: ana, isAdmin: true });
    expect(await saveTip(waiting.id, ana, "Gone")).toBe(false);
  });

  it("stores a tip as one trimmed line", () => {
    expect(cleanTip("  Cash only.\n Parking  out back ")).toBe("Cash only. Parking out back");
    expect(cleanTip("   ")).toBeNull();
    expect(cleanTip(null)).toBeNull();
    expect(cleanTip("x".repeat(500))).toHaveLength(280);
  });
});

describe("Discord claims", () => {
  it("hands out a place's post once, and only after approval", async () => {
    const ana = await user("Ana");
    const place = await add(ana, spot("Pixel Palace"));
    expect(await claimPlacePost(place.id)).toBe(false);
    await approvePlace(place.id);
    expect(await claimPlacePost(place.id)).toBe(true);
    expect(await claimPlacePost(place.id)).toBe(false);
  });

  it("hands out a member's tip once per place, even after clearing and writing again", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const place = await add(ana, spot("Pixel Palace"), true);
    await saveTip(place.id, ana, "Cash only");
    expect(await claimTipPost(place.id, ana)).toBe("Cash only");
    expect(await claimTipPost(place.id, ana)).toBeNull();
    await clearTip(place.id, ana);
    await saveTip(place.id, ana, "They take cards now");
    expect(await claimTipPost(place.id, ana)).toBeNull();
    await saveTip(place.id, bo, "Great CRT wall");
    expect(await claimTipPost(place.id, bo)).toBe("Great CRT wall");
  });
});

describe("forViewer", () => {
  async function mapWithTips() {
    const ana = await user("Ana");
    const bo = await user("Bo");
    const place = await add(ana, spot("Pixel Palace"), true);
    await saveTip(place.id, ana, "Cash only");
    await tick();
    await saveTip(place.id, bo, "Great CRT wall");
    return { ana, bo, places: await listPlaces() };
  }

  it("gives a visitor the tips with no names or member ids anywhere", async () => {
    const { ana, bo, places } = await mapWithTips();
    const shown = forViewer(places, null);
    expect(shown[0]).toMatchObject({ name: "Pixel Palace", suggestedBy: null, mine: false, myTip: null });
    expect(shown[0].tips).toEqual([
      { body: "Cash only", name: null, userId: null },
      { body: "Great CRT wall", name: null, userId: null },
    ]);
    const html = JSON.stringify(shown);
    for (const secret of ["Ana", "Bo", ana, bo]) expect(html).not.toContain(secret);
  });

  it("gives a member the names and their own tip, and only a host the ids for taking tips down", async () => {
    const { ana, bo, places } = await mapWithTips();
    const member = forViewer(places, { id: bo, isAdmin: false })[0];
    expect(member).toMatchObject({ suggestedBy: "Ana", mine: false, myTip: "Great CRT wall" });
    expect(member.tips).toEqual([
      { body: "Cash only", name: "Ana", userId: null },
      { body: "Great CRT wall", name: "Bo", userId: null },
    ]);
    const host = forViewer(places, { id: ana, isAdmin: true })[0];
    expect(host).toMatchObject({ mine: true, myTip: "Cash only" });
    expect(host.tips.map((t) => t.userId)).toEqual([ana, bo]);
  });
});
