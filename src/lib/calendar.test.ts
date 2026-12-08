import { describe, expect, it } from "vitest";
import { calendarFeed, calendarLinks, feedMeetups } from "./calendar";

const NOW = new Date("2026-12-07T12:00:00-08:00");

/** Joins folded lines back together, then returns each event's lines keyed by its month. */
function events(feed: string) {
  const lines = feed.replace(/\r\n /g, "").split("\r\n");
  const byMonth = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT") {
      const uid = current!.find((l) => l.startsWith("UID:"))!;
      byMonth.set(uid.slice("UID:meetup-".length, "UID:meetup-".length + 7), current!);
      current = null;
    } else current?.push(line);
  }
  return byMonth;
}

describe("feedMeetups", () => {
  it("runs from the first meetup through a year past the next one", () => {
    const keys = feedMeetups(NOW).map((m) => m.key);
    expect(keys[0]).toBe("2026-10");
    expect(keys.at(-1)).toBe("2027-12");
    expect(keys).toHaveLength(15);
  });

  it("moves on once a meetup ends", () => {
    // December's meetup ends at 8:30 PM on the 16th.
    expect(feedMeetups(new Date("2026-12-16T20:29:00-08:00")).at(-1)!.key).toBe("2027-12");
    expect(feedMeetups(new Date("2026-12-16T20:30:00-08:00")).at(-1)!.key).toBe("2028-01");
  });
});

describe("calendarFeed", () => {
  it("keeps each meetup on the schedule that was in effect, in UTC", () => {
    const byMonth = events(calendarFeed(new Map(), NOW));
    // 2nd Wednesday, 6 to 8 PM, in daylight time.
    expect(byMonth.get("2026-10")).toEqual(expect.arrayContaining(["DTSTART:20261015T010000Z", "DTEND:20261015T030000Z"]));
    // 3rd Wednesday, 6 to 8:30 PM, in standard time.
    expect(byMonth.get("2026-11")).toEqual(expect.arrayContaining(["DTSTART:20261119T020000Z", "DTEND:20261119T043000Z"]));
    // Back in daylight time.
    expect(byMonth.get("2027-06")).toEqual(expect.arrayContaining(["DTSTART:20270617T010000Z", "DTEND:20270617T033000Z"]));
  });

  it("says where, and gives every event a stable id", () => {
    const event = events(calendarFeed(new Map(), NOW)).get("2026-12")!;
    expect(event).toContain("UID:meetup-2026-12@sacretrogame.club");
    expect(event).toContain("DTSTAMP:20261207T200000Z");
    expect(event).toContain("SUMMARY:Sac Retro Game Club meetup");
    expect(event).toContain("LOCATION:Arcade Library\\, 2443 Marconi Ave\\, Sacramento\\, CA 95821");
  });

  it("names the game of the month where one is known", () => {
    const games = new Map([["2026-12", { title: "Super Metroid", platform: "SNES" }]]);
    const byMonth = events(calendarFeed(games, NOW));
    const description = (month: string) => byMonth.get(month)!.find((l) => l.startsWith("DESCRIPTION:"));
    expect(description("2026-12")).toBe(
      "DESCRIPTION:Game of the month: Super Metroid (SNES)\\n\\nDetails and the game of the month vote: https://sacretrogame.club/",
    );
    expect(description("2027-01")).toBe("DESCRIPTION:Details and the game of the month vote: https://sacretrogame.club/");
  });

  it("escapes a title a member typed", () => {
    const games = new Map([["2026-12", { title: "Rock; Paper,\r\nEND:VCALENDAR \\ Scissors", platform: "NES" }]]);
    const feed = calendarFeed(games, NOW);
    expect(feed.match(/END:VCALENDAR/g)).toHaveLength(2); // The real one, and the title's, which stays inside its line.
    expect(events(feed).get("2026-12")!.find((l) => l.startsWith("DESCRIPTION:"))).toContain(
      "Game of the month: Rock\\; Paper\\, END:VCALENDAR \\\\ Scissors (NES)\\n\\n",
    );
  });

  it("folds long lines at 75 bytes without splitting a character", () => {
    const title = "ポケットモンスター 赤・緑 ".repeat(8).trim();
    const feed = calendarFeed(new Map([["2026-12", { title, platform: "Game Boy" }]]), NOW);
    expect(feed.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(feed.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of feed.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(feed).not.toContain("�");
    expect(events(feed).get("2026-12")!.find((l) => l.startsWith("DESCRIPTION:"))).toContain(`${title} (Game Boy)`);
  });
});

describe("calendarLinks", () => {
  it("hands calendar apps a webcal address", () => {
    expect(calendarLinks()).toEqual({
      webcal: "webcal://sacretrogame.club/calendar.ics",
      google: "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fsacretrogame.club%2Fcalendar.ics",
    });
  });
});
