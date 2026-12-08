import { after } from "next/server";
import { EMAIL_HOURS, REMINDER_DAYS_BEFORE, WINNER_DAYS_AFTER, WINNER_GIVE_UP_DAYS_AFTER } from "@/data/emails";
import { MEETING_LIBRARY } from "@/data/meeting";
import { reminderMail, winnerMail } from "./club-mail";
import { pickForMonth } from "./game-picks";
import { gotmResults, meetupIn, monthKey, previousKey, type Cycle } from "./gotm";
import { settle } from "./gotm-announce";
import { listGameBallots, listNominations } from "./gotm-db";
import { pacificDay, pacificHour } from "./meeting";
import { emailSubscribers } from "./subscribers";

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
 * Whether the winner picked at a meetup should be emailed by now: from the next morning, during
 * the day only, for a few days. Discord hears the winner at the meetup; the email follows the
 * next morning, which is a different day of Resend's allowance than the "voting is open" email.
 */
export function winnerDue(meetup: { end: Date }, now = new Date()) {
  return (
    now >= pacificDay(meetup.end, WINNER_DAYS_AFTER, EMAIL_HOURS.from) &&
    now < pacificDay(meetup.end, WINNER_GIVE_UP_DAYS_AFTER, 0) &&
    daytime(now)
  );
}

/** Sends whichever of the two is due, after the response is sent. */
export function sendDueMailLater(cycle: Cycle, now = new Date()) {
  // The game for the upcoming meetup was voted on at the meetup before it.
  const month = monthKey(cycle.meeting.start);

  if (reminderDue(cycle, now)) {
    after(() =>
      emailSubscribers(`reminder:${month}`, async () => {
        const [game, nominations] = await Promise.all([pickForMonth(month), listNominations(cycle.key)]);
        return reminderMail({ meeting: cycle.meeting, library: MEETING_LIBRARY, game, cycle, nominations: nominations.length });
      }),
    );
  }

  if (winnerDue(meetupIn(previousKey(month)), now)) {
    after(async () => {
      try {
        const winner = await settle(month);
        if (!winner) return;
        // Keyed by the winner too, so a corrected result still goes out.
        await emailSubscribers(`winner:${month}:${winner.id}`, async () => {
          const [nominations, ballots] = await Promise.all([listNominations(month), listGameBallots(month)]);
          const { result } = gotmResults(nominations, ballots.map((b) => b.ranking));
          // If the count no longer matches what was announced (a nomination was removed since), leave the numbers out.
          return winnerMail(month, winner, result.winner === winner.id ? result : null);
        });
      } catch (e) {
        console.error("Winner email failed", e);
      }
    });
  }
}
