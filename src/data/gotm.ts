// Game of the month voting. Members nominate games any time before the vote, then rank the
// nominations on the afternoon and evening of the monthly meetup so everyone sees the winner
// together.
export const NOMINATIONS_PER_PERSON = 2;

/**
 * Voting opens this many minutes before the meetup starts: 3 PM for a 6 PM meetup, so nobody
 * has to rush a ballot during the meetup. It also puts the "voting is open" email ahead of the
 * daily reset of the email allowance (4 or 5 PM Pacific, see emails.ts), so it never shares a
 * day's allowance with the winner email the next morning.
 */
export const VOTE_OPENS_BEFORE_START_MIN = 180;
/** And closes this many minutes before the meetup ends, leaving time to reveal the winner. */
export const VOTE_CLOSES_BEFORE_END_MIN = 15;

export const PITCH_MAX = 200;

/** The longest description a host can give a month's game for the homepage card. */
export const DESCRIPTION_MAX = 300;
