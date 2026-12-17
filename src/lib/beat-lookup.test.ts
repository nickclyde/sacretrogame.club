import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Trimmed RetroAchievements answers, by endpoint and the id asked for.
const RA: Record<string, unknown> = {
  "API_GetConsoleIDs:": [{ ID: 16, Name: "GameCube" }, { ID: 7, Name: "NES/Famicom" }],
  "API_GetGameList:16": [{ ID: 4325, Title: "Luigi's Mansion" }],
  "API_GetGameList:7": [{ ID: 1472, Title: "DuckTales" }],
  "API_GetGameProgression:4325": { ConsoleName: "GameCube", MedianTimeToBeat: 27000, TimesUsedInBeatMedian: 420 },
  "API_GetGameProgression:1472": { ConsoleName: "NES/Famicom", MedianTimeToBeat: 5040, TimesUsedInBeatMedian: 1101 },
  "API_GetGameProgression:522": { ConsoleName: "Game Boy", MedianTimeToBeat: 3600, TimesUsedInBeatMedian: 5000 },
};

let calls: string[];
let down: boolean;

beforeEach(() => {
  vi.resetModules(); // Forgets the lists an earlier test loaded.
  vi.stubEnv("RA_API_KEY", "key");
  calls = [];
  down = false;
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    const endpoint = url.pathname.replace("/API/", "").replace(".php", "");
    const name = `${endpoint}:${url.searchParams.get("i") ?? ""}`;
    calls.push(name);
    if (down) return new Response("", { status: 500 });
    return name in RA ? Response.json(RA[name]) : new Response("", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** A fresh copy of the module, with RA's pacing off. */
async function load() {
  (await import("./retroachievements")).RA_PACING.gapMs = 0;
  return (await import("./beat-lookup")).beatTimeFrom;
}

it("finds a game by title when Wikidata has no RetroAchievements id", async () => {
  const beatTimeFrom = await load();
  expect(await beatTimeFrom([], { title: "Luigi's Mansion", platform: "NGC" })).toEqual({ seconds: 27000, console: null });
});

it("prefers the nominated console to the one Wikidata lists", async () => {
  const beatTimeFrom = await load();
  expect(await beatTimeFrom([522], { title: "DuckTales", platform: "NES" })).toEqual({ seconds: 5040, console: null });
});

it("falls back to Wikidata's ids on a platform RetroAchievements doesn't cover", async () => {
  const beatTimeFrom = await load();
  expect(await beatTimeFrom([522], { title: "DuckTales", platform: "PC" })).toEqual({ seconds: 3600, console: "Game Boy" });
});

it("loads each list once, but tries again after a failure", async () => {
  const beatTimeFrom = await load();
  const game = { title: "Luigi's Mansion", platform: "GameCube" };
  down = true;
  await expect(beatTimeFrom([], game)).rejects.toThrow();
  down = false;
  await beatTimeFrom([], game);
  await beatTimeFrom([], game);
  expect(calls.filter((c) => c === "API_GetConsoleIDs:")).toHaveLength(2);
  expect(calls.filter((c) => c === "API_GetGameList:16")).toHaveLength(1);
});
