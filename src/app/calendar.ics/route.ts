import { calendarFeed, type CalendarGame } from "@/lib/calendar";
import { finishMonths } from "@/lib/finishers";

// Which meetups the feed lists depends on the current time.
export const dynamic = "force-dynamic";

/** The meetups as a calendar feed to subscribe to. Public, and the same for everyone. */
export async function GET() {
  const games = new Map<string, CalendarGame>();
  let cache = "public, s-maxage=3600, stale-while-revalidate=86400";
  try {
    for (const month of await finishMonths()) games.set(month.key, month.pick);
  } catch (e) {
    // The dates don't need the database, so calendars still get them. Try for the games again soon.
    console.error("Couldn't read the games of the month for the calendar feed", e);
    cache = "public, s-maxage=60";
  }
  return new Response(calendarFeed(games), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="sac-retro-game-club.ics"',
      // Calendar apps fetch this every few hours, each on its own clock. Answering from the CDN
      // keeps them from waking the database every time.
      "Cache-Control": cache,
    },
  });
}
