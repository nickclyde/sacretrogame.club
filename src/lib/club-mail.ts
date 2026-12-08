import { fullAddress, type Library } from "@/data/libraries";
import { meetupDay, previousKey, type Cycle, type Nomination } from "./gotm";
import { blocksHtml, blocksText, escapeHtml, plainParagraph, type Block, type Span } from "./guide";
import type { IrvResult } from "./irv";
import { webUrl } from "./links";
import { TZ } from "./meeting";

/** An announcement for members who asked for club emails. Plain strings only: rendering escapes them. */
export type Mail = {
  subject: string;
  paragraphs: string[];
  /** The first link is shown as a button. */
  links: { label: string; url: string }[];
  /** Longer reading, below the links. */
  sections?: Section[];
};

export type Section = {
  heading?: string;
  blocks: Block[];
  /** Small print under the section, such as where it was quoted from. */
  note?: Span[];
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
  /** How many members have said they're going. */
  going: number;
}): Mail {
  const day = m.meeting.start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const paragraphs = [
    `The next meetup is ${day}, from ${clock(m.meeting.start)} to ${clock(m.meeting.end)} at ${m.library.name} (${fullAddress(m.library)}).`,
  ];
  if (m.game) {
    paragraphs.push(`We'll be talking about ${oneLine(m.game.title)} (${m.game.platform}), the current game of the month.`);
  }
  paragraphs.push(
    `We'll also pick the next game together. ` +
      (m.nominations
        ? `There ${m.nominations === 1 ? "is" : "are"} ${count(m.nominations, "nomination")} so far, and you can add yours`
        : "Nobody has nominated a game yet, so yours could be the first. You can add one") +
      ` until voting opens at ${clock(m.cycle.opensAt)} that day.`,
  );
  paragraphs.push(
    (m.going ? `${count(m.going, "member")} ${m.going === 1 ? "is" : "are"} going so far. ` : "") +
      "Let us know if you're coming, and what you're bringing.",
  );
  return {
    subject: `Sac Retro Game Club meets ${day}`,
    paragraphs,
    links: [
      // The RSVP box sits right under the meetup details on the homepage.
      { label: "RSVP", url: siteUrl("/#rsvp") },
      { label: "Nominate a game", url: siteUrl("/game-of-the-month") },
    ],
  };
}

export function votingMail(cycle: Pick<Cycle, "closesAt">, nominations: number): Mail {
  return {
    subject: "Voting is open for the next game of the month",
    paragraphs: [
      `Rank the ${count(nominations, "nomination")} by ${clock(cycle.closesAt)}. Results update live, and we'll reveal the winner together at the meetup.`,
    ],
    links: [{ label: "Vote now", url: siteUrl("/game-of-the-month") }],
  };
}

/**
 * Sent after the meetup that picked the game. Without a result, the vote count is left out.
 * `intro` is the opening of the game's Wikipedia article, and `guide` is a host's notes on the
 * ways to play it; each gets a section of its own when there is one.
 */
export function winnerMail(
  cycleKey: string,
  winner: Nomination,
  result: IrvResult | null,
  more: { intro?: string[]; guide?: Block[] } = {},
): Mail {
  const title = oneLine(winner.title);
  let how = "";
  if (result) {
    const last = result.rounds[result.rounds.length - 1];
    const rounds = result.rounds.length > 1 ? `after ${result.rounds.length} rounds` : "in the first round";
    how = ` with ${last.tallies[winner.id]} of ${result.ballots - last.exhausted} ballots ${rounds}`;
  }
  const about = winner.infoUrl && webUrl(winner.infoUrl);
  const intro = about && more.intro?.length ? more.intro : null;
  const guide = more.guide?.length ? more.guide : null;

  const sections: Section[] = [];
  if (about && intro) {
    sections.push({
      heading: "About the game",
      blocks: intro.map(plainParagraph),
      // Wikipedia's text is free to quote with credit and a link to its license.
      note: [
        { text: "From " },
        { text: "Wikipedia", url: about },
        { text: ", under " },
        { text: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
        { text: "." },
      ],
    });
  }
  // A guide that opens with its own heading doesn't need a second one.
  if (guide) sections.push({ heading: guide[0].kind === "heading" ? undefined : "How to play", blocks: guide });

  return {
    subject: `The new game of the month is ${title}`,
    paragraphs: [
      `${title} (${[winner.platform, winner.year].filter(Boolean).join(", ")}), nominated by ${oneLine(winner.nominator)}, won the club vote at the ${meetupDay(previousKey(cycleKey))} meetup${how}.`,
      `Start playing now, we'll talk about it at the ${meetupDay(cycleKey)} meetup. Any way of playing is encouraged, so play however makes it the most fun.` +
        (guide ? " Some of the ways to play are below." : ""),
    ],
    links: [
      // By the day after, the game of the month page has moved on to the next vote. The homepage shows the game.
      { label: "See the game", url: siteUrl("/") },
      // The quoted introduction links to the article itself.
      ...(about && !intro ? [{ label: "Read about the game", url: about }] : []),
    ],
    sections,
  };
}

const FOOTER = "You're getting this because you turned on club emails at sacretrogame.club.";

/** The text and HTML bodies of an announcement, ending with the reader's own unsubscribe link. */
export function renderMail(mail: Mail, unsubscribeUrl: string): { subject: string; text: string; html: string } {
  // Each section as blocks, heading first, with its small print kept apart.
  const sections = (mail.sections ?? []).map((s) => ({
    blocks: [...(s.heading ? [{ kind: "heading" as const, spans: [{ text: s.heading }] }] : []), ...s.blocks],
    note: s.note ? [{ kind: "paragraph" as const, lines: [s.note] }] : null,
  }));

  const text = [
    ...mail.paragraphs,
    mail.links.map((l) => `${l.label}: ${l.url}`).join("\n"),
    ...sections.flatMap((s) => [blocksText(s.blocks), s.note && blocksText(s.note)]),
    `--\n${FOOTER}\nUnsubscribe: ${unsubscribeUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const [button, ...more] = mail.links;
  const html = [
    `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;font-family:Verdana,Geneva,sans-serif;font-size:16px;line-height:1.5;color:#2a2340;background:#f3f1f6">`,
    `<div style="max-width:520px;margin:0 auto">`,
    `<p style="margin:0 0 16px;font-size:20px;font-weight:bold;color:#4f3fa0">Sac Retro Game Club</p>`,
    ...mail.paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`),
    button &&
      `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:10px 18px;border:3px solid #2a2340;background:#f2b90f;color:#2a2340;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></p>`,
    ...more.map((l) => `<p style="margin:0 0 16px"><a href="${escapeHtml(l.url)}" style="color:#4f3fa0">${escapeHtml(l.label)}</a></p>`),
    ...sections.flatMap((s) => [
      blocksHtml(s.blocks),
      s.note && `<div style="font-size:13px;color:#625a7c">${blocksHtml(s.note)}</div>`,
    ]),
    `<p style="margin:32px 0 0;font-size:13px;color:#625a7c">${escapeHtml(FOOTER)} <a href="${escapeHtml(unsubscribeUrl)}" style="color:#625a7c">Unsubscribe</a></p>`,
    `</div></body></html>`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: mail.subject, text, html };
}
