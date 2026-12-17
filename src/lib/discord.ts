import { categoryOf } from "@/data/places";
import type { Ballot, BallotInput } from "./ballot";
import { nameKey } from "./ballot";
import { meetupDay, type Cycle, type Nomination } from "./gotm";
import type { IrvResult } from "./irv";
import { webUrl } from "./links";
import { TZ } from "./meeting";
import type { Place } from "./places";
import { beatLine } from "./play-time";
import { LABELS, computeResults, headline } from "./results";

const RESULTS_URL = "https://sacretrogame.club/results";
const GOTM_URL = "https://sacretrogame.club/game-of-the-month";
const LEADERBOARD_URL = "https://sacretrogame.club/game-of-the-month/leaderboard";
const RSVP_URL = "https://sacretrogame.club/meetup#rsvp";
const MAP_URL = "https://sacretrogame.club/map";

// Names, game titles, and pitches are typed by members, so keep them from formatting or pinging.
export function plain(name: string) {
  return name.replace(/([\\*_~`|>#\[\]()@])/g, "\\$1");
}

function pollLine(title: string, before: IrvResult, after: IrvResult, labels: Record<string, string>) {
  if (!after.winner) return `**${title}:** no votes yet`;
  // A two-way tie is settled by eliminating one side, which leaves a final round
  // of one. Describe the last round that still had a contest.
  const contested = [...after.rounds].reverse().find((r) => Object.values(r.tallies).filter((v) => v > 0).length > 1);
  const round = contested ?? after.rounds[after.rounds.length - 1];
  const counted = after.ballots - round.exhausted;
  const votes = round.tallies[after.winner];
  const runnerUp = Object.keys(round.tallies)
    .filter((id) => id !== after.winner)
    .sort((a, b) => round.tallies[b] - round.tallies[a])[0];

  let line = `**${title}:** ${labels[after.winner]} with ${votes} of ${counted}`;
  if (runnerUp && round.tallies[runnerUp] === votes) {
    line += `, tied with ${labels[runnerUp]} and ahead only on the tie-break`;
  } else if (runnerUp && round.tallies[runnerUp] > 0) {
    line += `, ahead of ${labels[runnerUp]} (${round.tallies[runnerUp]})`;
  }
  line += after.rounds.length > 1 ? ` after ${after.rounds.length} rounds` : " in the first round";
  if (before.winner && before.winner !== after.winner) {
    line += `. 🔀 New leader, it was ${labels[before.winner]}`;
  }
  return line;
}

export function ballotMessage(previous: Ballot[], ballot: BallotInput) {
  const key = nameKey(ballot.name);
  const isUpdate = previous.some((b) => nameKey(b.name) === key);
  const current = [...previous.filter((b) => nameKey(b.name) !== key), ballot];
  const before = computeResults(previous);
  const after = computeResults(current);
  const { when, where } = headline(after);

  return [
    isUpdate
      ? `🗳️ **${plain(ballot.name)}** changed their ballot (${current.length} total)`
      : `🗳️ **${plain(ballot.name)}** voted, that's ballot #${current.length}`,
    `If voting ended now: **${when ?? "day and time undecided"}${where ? ` at ${where}` : ""}**`,
    "",
    pollLine("Day and time", before.slot, after.slot, LABELS.slot),
    pollLine("Week", before.week, after.week, LABELS.week),
    pollLine("Library", before.library, after.library, LABELS.library),
    "",
    `Round by round: <${RESULTS_URL}>`,
  ].join("\n");
}

/** Posts to a channel webhook. Never throws: a vote or nomination must not fail over this. */
async function postWebhook(url: string | undefined, content: string) {
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    if (!res.ok) console.error(`Discord webhook returned ${res.status}`);
  } catch (e) {
    console.error("Discord webhook failed", e);
  }
}

/** Posts to the meeting vote channel webhook in DISCORD_WEBHOOK_URL. */
export function announceBallot(previous: Ballot[], ballot: BallotInput) {
  return postWebhook(process.env.DISCORD_WEBHOOK_URL, ballotMessage(previous, ballot));
}

/** Posts to the game of the month channel webhook in DISCORD_GOTM_WEBHOOK_URL. */
export function announceGotm(content: string) {
  return postWebhook(process.env.DISCORD_GOTM_WEBHOOK_URL, content);
}

function gameLine(n: Nomination) {
  const href = n.infoUrl && webUrl(n.infoUrl);
  // Angle brackets stop the link from unfurling into an embed. Encoding parentheses keeps
  // links like Wikipedia's "Chrono_Trigger_(video_game)" from ending the markdown early.
  const title = href ? `[${plain(n.title)}](<${href.replace(/\(/g, "%28").replace(/\)/g, "%29")}>)` : plain(n.title);
  return `**${title}** (${plain([n.platform, n.year].filter(Boolean).join(", "))})`;
}

export function nominationMessage(n: Nomination, total: number) {
  const lines = [`🎮 **${plain(n.nominator)}** nominated ${gameLine(n)} for the next game of the month`];
  if (n.pitch) lines.push(`> ${plain(n.pitch.replace(/\s+/g, " "))}`);
  if (n.beat) lines.push(`⏱️ ${plain(beatLine(n.beat))}`);
  lines.push("", `${total} nomination${total === 1 ? "" : "s"} so far: <${GOTM_URL}>`);
  return lines.join("\n");
}

export function votingOpenMessage(cycle: Cycle, nominations: number) {
  const closes = cycle.closesAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  return [
    `🗳️ Voting is open for the next game of the month!`,
    `Rank the ${nominations} nomination${nominations === 1 ? "" : "s"} by ${closes}. Results update live, and we'll reveal the winner together at the meetup.`,
    `<${GOTM_URL}>`,
  ].join("\n");
}

export function winnerMessage(cycleKey: string, winner: Nomination, result: IrvResult) {
  const last = result.rounds[result.rounds.length - 1];
  const counted = result.ballots - last.exhausted;
  const rounds = result.rounds.length > 1 ? `after ${result.rounds.length} rounds` : "in the first round";
  return [
    `🏆 The new game of the month is ${gameLine(winner)}, nominated by ${plain(winner.nominator)}!`,
    // A game named for a month reads as "wait until then", so say when to play it instead.
    `Start playing now, we'll talk about it at the ${meetupDay(cycleKey)} meetup.`,
    `It won with ${last.tallies[winner.id]} of ${counted} ballots ${rounds}. Round by round: <${GOTM_URL}>`,
  ].join("\n");
}

/** Posts to the meetup channel webhook in DISCORD_MEETUP_WEBHOOK_URL. */
export function announceMeetup(content: string) {
  return postWebhook(process.env.DISCORD_MEETUP_WEBHOOK_URL, content);
}

/** A member said what they're bringing to a meetup. `going` is the headcount so far, them included. */
export function bringingMessage(meetup: Date, name: string, bringing: string, going: number) {
  const day = meetup.toLocaleDateString("en-US", { timeZone: TZ, month: "long", day: "numeric" });
  return [
    `🎒 **${plain(name)}** is coming to the ${day} meetup and bringing: ${plain(bringing.replace(/\s+/g, " "))}`,
    `${going} going so far: <${RSVP_URL}>`,
  ].join("\n");
}

export type FinishNote = { via: "honor" | "ra"; mastered: boolean; hardcore: boolean };

/** `current` is whether the game is the one being played now. Older picks can still be finished. */
export function finishedMessage(current: boolean, name: string, title: string, f: FinishNote, count: number) {
  const how = f.via === "ra" ? ` (${f.mastered ? "mastered" : "beaten"} on RetroAchievements${f.hardcore ? " in hardcore" : ""})` : "";
  return [
    `🏁 **${plain(name)}** finished **${plain(title)}**, ${current ? "the" : "a past"} game of the month${how}!`,
    `${count} ${count === 1 ? "member has" : "members have"} finished it so far: <${LEADERBOARD_URL}>`,
  ].join("\n");
}

/** Posts to the retro map channel webhook in DISCORD_MAP_WEBHOOK_URL. */
export function announceMap(content: string) {
  return postWebhook(process.env.DISCORD_MAP_WEBHOOK_URL, content);
}

type Spot = Pick<Place, "id" | "name" | "category" | "address" | "suggestedBy">;

/** A place went onto the retro map. Names the member who suggested it, since the server is members only. */
export function placeMessage(p: Spot) {
  const by = p.suggestedBy ? `, suggested by ${plain(p.suggestedBy)}` : "";
  return [
    `📍 New on the retro map: **${plain(p.name)}** (${categoryOf(p.category).label.toLowerCase()})${by}`,
    plain(p.address),
    `Been there? Leave a tip: <${MAP_URL}?place=${p.id}>`,
  ].join("\n");
}

/** A member left their first tip for a place on the retro map. */
export function tipMessage(p: Pick<Spot, "id" | "name">, name: string, tip: string) {
  return [
    `💬 **${plain(name)}** left a tip for **${plain(p.name)}** on the retro map`,
    `> ${plain(tip.replace(/\s+/g, " "))}`,
    `<${MAP_URL}?place=${p.id}>`,
  ].join("\n");
}
