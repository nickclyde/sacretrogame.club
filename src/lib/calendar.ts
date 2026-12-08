import { fullAddress } from "@/data/libraries";
import { FIRST_MEETUP, MEETING_LIBRARY, MEETINGS } from "@/data/meeting";
import { siteUrl } from "./club-mail";
import { addMonths, meetupIn, monthKey } from "./gotm";
import { nextMeeting } from "./meeting";

/** How many meetups past the next one the feed lists. Later ones show up as the months go by. */
const MONTHS_AHEAD = 12;

const NAME = "Sac Retro Game Club";

export type CalendarGame = { title: string; platform: string };

/** Links that subscribe a calendar app to the feed, so it keeps following the schedule. */
export function calendarLinks() {
  // Calendar apps claim webcal: links. Google only takes a feed address through its own page.
  const webcal = siteUrl("/calendar.ics").replace(/^https?:/, "webcal:");
  return { webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` };
}

/** Every meetup the feed lists, oldest first: from the first one through a year from now. */
export function feedMeetups(now = new Date()) {
  const last = addMonths(monthKey(nextMeeting(MEETINGS, now).start), MONTHS_AHEAD);
  const meetups: { key: string; start: Date; end: Date }[] = [];
  for (let key = FIRST_MEETUP; key <= last; key = addMonths(key, 1)) meetups.push({ key, ...meetupIn(key) });
  return meetups;
}

/** 2026-12-17T02:00:00.000Z as 20261217T020000Z. Times are in UTC, so calendars place them in any time zone. */
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Escapes a text value. Game titles are typed by members, so control characters go too. */
function text(s: string) {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n]/gu, " ")
    .replace(/[,;\\]/g, "\\$&")
    .replace(/\n/g, "\\n");
}

/** A line holds at most 75 bytes. Longer ones carry on after a line break and a space, never mid-character. */
function fold(line: string) {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      parts.push(part);
      part = " ";
      bytes = 1;
    }
    part += char;
    bytes += size;
  }
  parts.push(part);
  return parts.join("\r\n");
}

/**
 * The meetups as an iCalendar feed (RFC 5545) for calendar apps to subscribe to. Each meetup is
 * its own event rather than one repeating event, because the schedule has changed before. An
 * event's UID is its month, so a meetup that moves is updated in place in people's calendars.
 */
export function calendarFeed(games: Map<string, CalendarGame>, now = new Date()): string {
  const about = "Monthly meetups of the Sac Retro Game Club, a community for retro gaming fans in Sacramento and beyond.";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sac Retro Game Club//Meetups//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    // Each of these comes in a standard spelling (RFC 7986) and the older one more apps read.
    `NAME:${text(NAME)}`,
    `X-WR-CALNAME:${text(NAME)}`,
    `DESCRIPTION:${text(about)}`,
    `X-WR-CALDESC:${text(about)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
    `URL:${siteUrl("/")}`,
  ];
  for (const { key, start, end } of feedMeetups(now)) {
    const game = games.get(key);
    const description = [
      ...(game ? [`Game of the month: ${game.title.replace(/\s+/g, " ").trim()} (${game.platform})`] : []),
      `Details and the game of the month vote: ${siteUrl("/")}`,
    ].join("\n\n");
    lines.push(
      "BEGIN:VEVENT",
      // Not from SITE_URL: the UID has to stay the same wherever the feed is served from.
      `UID:meetup-${key}@sacretrogame.club`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${text(`${NAME} meetup`)}`,
      `LOCATION:${text(`${MEETING_LIBRARY.name}, ${fullAddress(MEETING_LIBRARY)}`)}`,
      `GEO:${MEETING_LIBRARY.lat};${MEETING_LIBRARY.lng}`,
      `DESCRIPTION:${text(description)}`,
      `URL:${siteUrl("/")}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
