import { after } from "next/server";
import {
  EMAIL_HOURS,
  REMINDER_DAYS_BEFORE,
  WINNER_DAYS_AFTER,
  WINNER_GIVE_UP_DAYS_AFTER,
  WINNER_WITHOUT_GUIDE_DAYS_AFTER,
} from "@/data/emails";
import { MEETING_LIBRARY } from "@/data/meeting";
import { reminderMail, winnerMail, type Mail } from "./club-mail";
import { pickForMonth } from "./game-picks";
import { gotmResults, meetupIn, monthKey, previousKey, type Cycle, type Nomination } from "./gotm";
import { settle } from "./gotm-announce";
import { getHowToPlay, listGameBallots, listNominations } from "./gotm-db";
import { parseGuide } from "./guide";
import { pacificDay, pacificHour } from "./meeting";
import { listRsvps, rsvpSummary } from "./rsvp";
import { emailSubscribers } from "./subscribers";
import { wikipediaIntro } from "./wikipedia";

// The two club emails that go out at a set time rather than the moment something happens: the
// meetup reminder and the game of the month winner. There is no scheduler, so the first page
// load after one comes due sends it, and later loads catch members who signed up since or
// who were held back by the daily cap.

const daytime = (now: Date) => pacificHour(now) >= EMAIL_HOURS.from && pacificHour(now) < EMAIL_HOURS.until;

/**
 * Whether the reminder for the cycle's meetup should be out by now: from the morning a week
 * before, during the day only, until voting opens (which gets its own email).
 */
export function reminderDue(cycle: Pick<Cycle, "meeting" | "phase">, now = new Date()) {
  return (
    cycle.phase === "nominating" &&
    now >= pacificDay(cycle.meeting.start, -REMINDER_DAYS_BEFORE, EMAIL_HOURS.from) &&
    daytime(now)
  );
}

/**
 * Whether the winner picked at a meetup should be emailed by now, during the day only. Discord
 * hears the winner at the meetup. The email follows from the next morning, which is a different
 * day of Resend's allowance than the "voting is open" email, once a host has saved a "how to
 * play" guide to go with it. Without a guide it waits a couple more days, then goes out anyway.
 */
export function winnerDue(meetup: { end: Date }, hasGuide: boolean, now = new Date()) {
  const days = hasGuide ? WINNER_DAYS_AFTER : WINNER_WITHOUT_GUIDE_DAYS_AFTER;
  return (
    now >= pacificDay(meetup.end, days, EMAIL_HOURS.from) &&
    now < pacificDay(meetup.end, WINNER_GIVE_UP_DAYS_AFTER, 0) &&
    daytime(now)
  );
}

/** When the winner email for a month's game goes out, with and without a guide, and when it is dropped. */
export function winnerMailTimes(month: string) {
  const { end } = meetupIn(previousKey(month));
  return {
    withGuide: pacificDay(end, WINNER_DAYS_AFTER, EMAIL_HOURS.from),
    withoutGuide: pacificDay(end, WINNER_WITHOUT_GUIDE_DAYS_AFTER, EMAIL_HOURS.from),
    givenUp: pacificDay(end, WINNER_GIVE_UP_DAYS_AFTER, 0),
  };
}

/**
 * The winner email for a month's game: the vote count, the opening of the game's Wikipedia
 * article, and the host's guide, whichever of those there are.
 */
export async function buildWinnerMail(month: string, winner: Nomination, guide: string | null): Promise<Mail> {
  const [nominations, ballots, intro] = await Promise.all([
    listNominations(month),
    listGameBallots(month),
    winner.infoUrl ? wikipediaIntro(winner.infoUrl) : [],
  ]);
  const { result } = gotmResults(nominations, ballots.map((b) => b.ranking));
  // If the count no longer matches what was announced (a nomination was removed since), leave the numbers out.
  return winnerMail(month, winner, result.winner === winner.id ? result : null, { intro, guide: guide ? parseGuide(guide) : [] });
}

/** Sends whichever of the two is due, after the response is sent. */
export function sendDueMailLater(cycle: Cycle, now = new Date()) {
  // The game for the upcoming meetup was voted on at the meetup before it.
  const month = monthKey(cycle.meeting.start);

  if (reminderDue(cycle, now)) {
    after(() =>
      emailSubscribers(`reminder:${month}`, async () => {
        const [game, nominations, rsvps] = await Promise.all([pickForMonth(month), listNominations(cycle.key), listRsvps(month)]);
        return reminderMail({
          meeting: cycle.meeting,
          library: MEETING_LIBRARY,
          game,
          cycle,
          nominations: nominations.length,
          going: rsvpSummary(rsvps).going,
        });
      }),
    );
  }

  const picked = meetupIn(previousKey(month));
  if (winnerDue(picked, true, now)) {
    after(async () => {
      try {
        const winner = await settle(month);
        if (!winner) return;
        const guide = await getHowToPlay(month);
        if (!winnerDue(picked, Boolean(guide), now)) return;
        // Keyed by the winner too, so a corrected result still goes out.
        await emailSubscribers(`winner:${month}:${winner.id}`, () => buildWinnerMail(month, winner, guide));
      } catch (e) {
        console.error("Winner email failed", e);
      }
    });
  }
}
