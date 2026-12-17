import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CONSOLES = [{ ID: 16, Name: "GameCube" }, { ID: 7, Name: "NES/Famicom" }];
const GAMES: Record<string, unknown> = {
  16: [{ ID: 4325, Title: "Luigi's Mansion" }],
  7: [{ ID: 6836, Title: "Contra [Subset - Multiplayer]" }, { ID: 1447, Title: "Contra" }, { ID: 1632, Title: "Contra Force" }],
};

let raDown: boolean;
let wikidataIds: string[] | null; // Null when Wikidata is down.

beforeEach(() => {
  vi.resetModules(); // Forgets the lists an earlier test loaded, and starts a new dev database.
  vi.stubEnv("RA_API_KEY", "key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  raDown = false;
  wikidataIds = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(input);
    if (url.hostname === "www.wikidata.org") {
      if (!wikidataIds) return new Response("", { status: 503 });
      const P11393 = wikidataIds.map((value) => ({ rank: "normal", mainsnak: { datavalue: { value } } }));
      return Response.json({ entities: { Q1: { id: "Q1", claims: { P11393 } } } });
    }
    if (raDown) return new Response("", { status: 500 });
    return Response.json(url.pathname.includes("API_GetConsoleIDs") ? CONSOLES : GAMES[url.searchParams.get("i")!]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function withoutPacing() {
  (await import("./retroachievements")).RA_PACING.gapMs = 0;
}

describe("raSetIds", () => {
  const load = async () => {
    await withoutPacing();
    return (await import("./ra-sets")).raSetIds;
  };

  it("finds a game Wikidata has no id for", async () => {
    expect(await (await load())({ title: "Luigi's Mansion", platform: "NGC" }, [])).toEqual([4325]);
  });

  it("puts the nominated console's set first, keeps other consoles, and drops bonus sets", async () => {
    expect(await (await load())({ title: "Contra", platform: "NES" }, [6836, 12394, 1447])).toEqual([1447, 12394]);
  });

  it("keeps Wikidata's ids for an unknown platform or title, or without a key", async () => {
    const raSetIds = await load();
    expect(await raSetIds({ title: "Contra", platform: "MSX" }, [5])).toEqual([5]);
    expect(await raSetIds({ title: "Probotector", platform: "NES" }, [5])).toEqual([5]);
    vi.stubEnv("RA_API_KEY", "");
    expect(await raSetIds({ title: "Contra", platform: "NES" }, [5])).toEqual([5]);
  });
});

describe("storeRaGameIds", () => {
  const KEY = "2027-01";
  const contra = { wikidataId: "Q1", title: "Contra", platform: "NES" };

  async function store(winner: { wikidataId: string | null; title: string; platform: string }) {
    await withoutPacing();
    await (await import("./gotm-announce")).storeRaGameIds(KEY, winner);
    return (await import("./gotm-db")).getGuideState(KEY).then((g) => g.raGameIds);
  }

  beforeEach(async () => (await import("./db")).resetDevDb());

  it("saves the real game instead of the bonus set Wikidata lists", async () => {
    wikidataIds = ["6836"];
    expect(await store(contra)).toEqual([1447]);
  });

  it("works for a winner that was entered by hand", async () => {
    expect(await store({ ...contra, wikidataId: null })).toEqual([1447]);
  });

  it("saves what one source knows when the other is down", async () => {
    wikidataIds = null;
    expect(await store(contra)).toEqual([1447]);
  });

  it("saves Wikidata's ids when RetroAchievements is down", async () => {
    raDown = true;
    wikidataIds = ["12394"];
    expect(await store(contra)).toEqual([12394]);
  });

  it("never replaces sets a host chose", async () => {
    const { setRaGameIds } = await import("./gotm-db");
    await setRaGameIds(KEY, [99]);
    expect(await store(contra)).toEqual([99]);
  });
});
