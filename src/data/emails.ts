// Club emails, for members who turned them on. Nothing here runs on a timer: an email goes
// out on the first page load after it comes due.

/** The meetup reminder goes out this many days before the meetup. */
export const REMINDER_DAYS_BEFORE = 7;

/**
 * The game of the month winner goes out this many days after the meetup that picked it, as long
 * as a host has saved a "how to play" guide to send with it.
 */
export const WINNER_DAYS_AFTER = 1;
/** With no guide by this many days after the meetup, the winner goes out without one. */
export const WINNER_WITHOUT_GUIDE_DAYS_AFTER = 3;
/** If nobody loads the site for this many days after the meetup, the winner email is dropped as old news. */
export const WINNER_GIVE_UP_DAYS_AFTER = 7;

/** Those two only go out between these Pacific hours, so nobody's phone buzzes at night. */
export const EMAIL_HOURS = { from: 9, until: 20 };

/**
 * The most announcement emails sent in one UTC day. Resend's free plan sends 100 emails per UTC
 * day (it resets at 4 or 5 PM Pacific), and the rest is left for sign-in links, which people need
 * most on vote night. Voting opens before the reset and the winner goes out the morning after it,
 * so each of the three emails normally has a day to itself. Members past the cap get the reminder
 * or the winner on a later page load; "voting is open" is only sent once, so they miss that one.
 * Raise this on a paid plan.
 */
export const ANNOUNCEMENTS_PER_DAY = 90;
