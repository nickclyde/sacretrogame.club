import { beforeEach, describe, expect, it } from "vitest";
import { signInWith } from "./auth/users";
import { resetDevDb } from "./db";
import { claimBringingPost, cleanBringing, clearRsvp, headcount, listRsvps, removeBringing, rsvpSummary, saveRsvp } from "./rsvp";

const DEC = "2026-12";

async function user(name: string) {
  const r = await signInWith({ provider: "discord", subject: name, email: null, displayName: name }, null);
  if (!("userId" in r)) throw new Error("sign-in failed");
  return r.userId;
}

/**
 * Lets the clock move on between two members' answers. The test database only keeps whole
 * milliseconds, so back to back answers can tie, and ties are ordered by random member ids.
 */
const aMomentLater = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
  resetDevDb();
});

describe("saving an RSVP", () => {
  it("keeps one answer per member and meetup, in the order people first answered", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    await saveRsvp(DEC, ana, "maybe", null);
    await aMomentLater();
    await saveRsvp(DEC, bo, "going", "  a CRT\nand a Saturn ");
    await saveRsvp(DEC, ana, "going", "snacks");
    await saveRsvp("2027-01", ana, "no", null);
    expect(await listRsvps(DEC)).toEqual([
      { userId: ana, name: "Ana", answer: "going", bringing: "snacks" },
      { userId: bo, name: "Bo", answer: "going", bringing: "a CRT and a Saturn" },
    ]);
  });

  it("drops the note when the answer is no", async () => {
    const ana = await user("Ana");
    await saveRsvp(DEC, ana, "going", "a Saturn");
    await saveRsvp(DEC, ana, "no", "a Saturn");
    expect(await listRsvps(DEC)).toMatchObject([{ answer: "no", bringing: null }]);
  });

  it("can be cleared and given again", async () => {
    const ana = await user("Ana");
    const bo = await user("Bo");
    await saveRsvp(DEC, ana, "going", "a Saturn");
    await saveRsvp(DEC, bo, "going", null);
    await clearRsvp(DEC, ana);
    expect((await listRsvps(DEC)).map((r) => r.name)).toEqual(["Bo"]);
    await aMomentLater();
    await saveRsvp(DEC, ana, "maybe", null);
    expect(await listRsvps(DEC)).toMatchObject([{ name: "Bo" }, { name: "Ana", answer: "maybe", bringing: null }]);
  });
});

describe("claimBringingPost", () => {
  it("hands out the note once, even after clearing and answering again", async () => {
    const ana = await user("Ana");
    await saveRsvp(DEC, ana, "going", "a Saturn");
    expect(await claimBringingPost(DEC, ana)).toBe("a Saturn");
    expect(await claimBringingPost(DEC, ana)).toBeNull();
    await clearRsvp(DEC, ana);
    await saveRsvp(DEC, ana, "going", "a Dreamcast");
    expect(await claimBringingPost(DEC, ana)).toBeNull();
  });

  it("waits for a member who is going and has a note", async () => {
    const ana = await user("Ana");
    await saveRsvp(DEC, ana, "going", null);
    expect(await claimBringingPost(DEC, ana)).toBeNull();
    await saveRsvp(DEC, ana, "maybe", "a Saturn");
    expect(await claimBringingPost(DEC, ana)).toBeNull();
    await saveRsvp(DEC, ana, "going", "a Saturn");
    expect(await claimBringingPost(DEC, ana)).toBe("a Saturn");
  });
});

describe("removeBringing", () => {
  it("takes down the note and leaves the answer", async () => {
    const ana = await user("Ana");
    await saveRsvp(DEC, ana, "going", "something rude");
    expect(await removeBringing(DEC, ana)).toBe(true);
    expect(await removeBringing(DEC, ana)).toBe(false);
    expect(await listRsvps(DEC)).toMatchObject([{ answer: "going", bringing: null }]);
  });
});

describe("rsvpSummary", () => {
  it("counts heads and lists gear from members who are going, without names", async () => {
    const [ana, bo, cy, di] = await Promise.all(["Ana", "Bo", "Cy", "Di"].map(user));
    await saveRsvp(DEC, ana, "going", "a CRT");
    await saveRsvp(DEC, bo, "going", null);
    await saveRsvp(DEC, cy, "maybe", "a Saturn");
    await saveRsvp(DEC, di, "no", null);
    const summary = rsvpSummary(await listRsvps(DEC));
    expect(summary).toEqual({ going: 2, maybe: 1, gear: ["a CRT"] });
    expect(JSON.stringify(summary)).not.toMatch(/Ana|Bo|Cy|Di/);
  });
});

describe("headcount", () => {
  it("names only the groups that have someone", () => {
    expect(headcount({ going: 6, maybe: 2 })).toBe("6 going, 2 maybe");
    expect(headcount({ going: 1, maybe: 0 })).toBe("1 going");
    expect(headcount({ going: 0, maybe: 3 })).toBe("3 maybe");
    expect(headcount({ going: 0, maybe: 0 })).toBeNull();
  });
});

describe("cleanBringing", () => {
  it("keeps a note to one trimmed line, or nothing", () => {
    expect(cleanBringing(" a CRT \n and a Saturn ")).toBe("a CRT and a Saturn");
    expect(cleanBringing("   ")).toBeNull();
    expect(cleanBringing(null)).toBeNull();
    expect(cleanBringing("x".repeat(300))).toHaveLength(100);
  });
});
