// Fills in HowLongToBeat ids and RetroAchievements times to beat for nominations that are missing
// them. Also looks again at times for a different console than the nominated one, in case there is
// a better one now. Run `pnpm migrate` first. Dry run by default; pass --apply to write.
// Needs DATABASE_URL and RA_API_KEY. A later env file wins, so put the one with the real key last.
// Usage: pnpm dlx tsx --env-file=.env.local --env-file=.env scripts/backfill-play-times.mts [--apply]
import { beatTimeFrom } from "../src/lib/beat-lookup";
import { sql } from "../src/lib/db";
import { beatText, hltbUrl } from "../src/lib/play-time";
import { raConfigured } from "../src/lib/retroachievements";
import { getPlayTimeIds } from "../src/lib/wikidata";

type Row = {
  id: string;
  cycle: string;
  title: string;
  platform: string;
  wikidata_id: string;
  hltb_id: number | null;
  beat_seconds: number | null;
  beat_console: string | null;
};

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
if (!raConfigured()) throw new Error("RA_API_KEY is not set");
const apply = process.argv.includes("--apply");

const rows = await sql<Row>`
  select id, cycle, title, platform, wikidata_id, hltb_id, beat_seconds, beat_console from nominations
  where wikidata_id is not null and removed_at is null
    and (hltb_id is null or beat_seconds is null or beat_console is not null)
  order by created_at`;
console.log(`${rows.length} nomination${rows.length === 1 ? "" : "s"} to look up.`);

const ids = await getPlayTimeIds(rows.map((r) => r.wikidata_id));
for (const row of rows) {
  const found = ids.get(row.wikidata_id);
  const hltbId = row.hltb_id ?? found?.hltbId ?? null;
  const settled = row.beat_seconds !== null && row.beat_console === null;
  let beat = null;
  let failed = "";
  if (!settled) {
    try {
      beat = await beatTimeFrom(found?.raIds ?? [], row);
    } catch (e) {
      failed = ` (lookup failed: ${(e as Error).message})`;
    }
  }
  const time = settled ? "already has a time" : beat ? beatText(beat) : `no time${failed}`;
  console.log(`  ${row.cycle} ${row.title} (${row.platform}): ${time}, ${hltbId ? hltbUrl(hltbId) : "no link"}`);
  if (!apply) continue;
  if (hltbId !== row.hltb_id) await sql`update nominations set hltb_id = ${hltbId} where id = ${row.id}`;
  if (beat) await sql`update nominations set beat_seconds = ${beat.seconds}, beat_console = ${beat.console} where id = ${row.id}`;
}
if (!apply && rows.length) console.log("Dry run. Pass --apply to save.");
