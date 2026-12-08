import { fullAddress, type Library } from "@/data/libraries";
import { monthName, previousKey, type Cycle, type Nomination } from "./gotm";
import type { IrvResult } from "./irv";
import { webUrl } from "./links";
import { TZ } from "./meeting";

/** An announcement for members who asked for club emails. Plain strings only: rendering escapes them. */
export type Mail = {
  subject: string;
  paragraphs: string[];
  /** The first link is shown as a button. */
  links: { label: string; url: string }[];
};

/** Emailed links always point at the public site, whichever deployment sends them. */
export function siteUrl(path = "") {
  return (process.env.SITE_URL || "https://sacretrogame.club").replace(/\/$/, "") + path;
}

// Game titles and names are typed by members. Line breaks have no place in a subject.
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const clock = (d: Date) =>
  d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: d.getUTCMinutes() ? "2-digit" : undefined });
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function reminderMail(m: {
  meeting: { start: Date; end: Date };
  library: Library;
  /** The game being discussed at this meetup, if one was picked. */
  game: { title: string; platform: string } | null;
  /** The vote held at this meetup. */
  cycle: Pick<Cycle, "key" | "opensAt">;
  nominations: number;
}): Mail {
  const day = m.meeting.start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const month = m.meeting.start.toLocaleDateString("en-US", { timeZone: TZ, month: "long" });
  const paragraphs = [
    `The next meetup is ${day}, from ${clock(m.meeting.start)} to ${clock(m.meeting.end)} at ${m.library.name} (${fullAddress(m.library)}).`,
  ];
  if (m.game) {
    paragraphs.push(`We'll be talking about ${oneLine(m.game.title)} (${m.game.platform}), ${month}'s game of the month.`);
  }
  paragraphs.push(
    `We'll also pick ${monthName(m.cycle.key)}'s game together. ` +
      (m.nominations
        ? `There ${m.nominations === 1 ? "is" : "are"} ${count(m.nominations, "nomination")} so far, and you can add yours`
        : "Nobody has nominated a game yet, so yours could be the first. You can add one") +
      ` until voting opens at ${clock(m.cycle.opensAt)} that day.`,
  );
  return {
    subject: `Sac Retro Game Club meets ${day}`,
    paragraphs,
    links: [
      { label: "Meetup details", url: siteUrl("/") },
      { label: "Nominate a game", url: siteUrl("/game-of-the-month") },
    ],
  };
}

export function votingMail(cycle: Pick<Cycle, "key" | "closesAt">, nominations: number): Mail {
  return {
    subject: `Voting is open for ${monthName(cycle.key)}'s game of the month`,
    paragraphs: [
      `Rank the ${count(nominations, "nomination")} by ${clock(cycle.closesAt)}. Results update live, and we'll reveal the winner together at the meetup.`,
    ],
    links: [{ label: "Vote now", url: siteUrl("/game-of-the-month") }],
  };
}

/** Sent the day after the meetup that picked the game. Without a result, the vote count is left out. */
export function winnerMail(cycleKey: string, winner: Nomination, result: IrvResult | null): Mail {
  const month = monthName(cycleKey);
  const title = oneLine(winner.title);
  let how = "";
  if (result) {
    const last = result.rounds[result.rounds.length - 1];
    const rounds = result.rounds.length > 1 ? `after ${result.rounds.length} rounds` : "in the first round";
    how = ` with ${last.tallies[winner.id]} of ${result.ballots - last.exhausted} ballots ${rounds}`;
  }
  const about = winner.infoUrl && webUrl(winner.infoUrl);
  return {
    subject: `${month}'s game of the month is ${title}`,
    paragraphs: [
      `${title} (${[winner.platform, winner.year].filter(Boolean).join(", ")}), nominated by ${oneLine(winner.nominator)}, won the club vote at the ${monthName(previousKey(cycleKey))} meetup${how}.`,
      `We'll talk about it at the ${month} meetup. Any way of playing is encouraged, so play however makes it the most fun.`,
    ],
    links: [
      { label: "See how the vote went", url: siteUrl("/game-of-the-month") },
      ...(about ? [{ label: "Read about the game", url: about }] : []),
    ],
  };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const FOOTER = "You're getting this because you turned on club emails at sacretrogame.club.";

/** The text and HTML bodies of an announcement, ending with the reader's own unsubscribe link. */
export function renderMail(mail: Mail, unsubscribeUrl: string): { subject: string; text: string; html: string } {
  const text = [
    ...mail.paragraphs,
    mail.links.map((l) => `${l.label}: ${l.url}`).join("\n"),
    `--\n${FOOTER}\nUnsubscribe: ${unsubscribeUrl}`,
  ].join("\n\n");

  const [button, ...more] = mail.links;
  const html = [
    `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;font-family:Verdana,Geneva,sans-serif;font-size:16px;line-height:1.5;color:#2a2340;background:#f3f1f6">`,
    `<div style="max-width:520px;margin:0 auto">`,
    `<p style="margin:0 0 16px;font-size:20px;font-weight:bold;color:#4f3fa0">Sac Retro Game Club</p>`,
    ...mail.paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`),
    button &&
      `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:10px 18px;border:3px solid #2a2340;background:#f2b90f;color:#2a2340;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></p>`,
    ...more.map((l) => `<p style="margin:0 0 16px"><a href="${escapeHtml(l.url)}" style="color:#4f3fa0">${escapeHtml(l.label)}</a></p>`),
    `<p style="margin:32px 0 0;font-size:13px;color:#625a7c">${escapeHtml(FOOTER)} <a href="${escapeHtml(unsubscribeUrl)}" style="color:#625a7c">Unsubscribe</a></p>`,
    `</div></body></html>`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: mail.subject, text, html };
}
