import { describe, expect, it } from "vitest";
import { MEETING_LIBRARY } from "@/data/meeting";
import { renderMail, reminderMail, votingMail, winnerMail } from "./club-mail";
import { gotmCycle, gotmResults, type Nomination } from "./gotm";

const nom = (id: string, title: string, extra: Partial<Nomination> = {}): Nomination => ({
  id, userId: "u", nominator: "Ana", wikidataId: null, title, platform: "SNES", year: 1995, cover: null, infoUrl: null, pitch: null, ...extra,
});

describe("reminderMail", () => {
  const cycle = gotmCycle(new Date("2026-12-14T09:00:00-08:00"));
  const base = { meeting: cycle.meeting, library: MEETING_LIBRARY, cycle };

  it("says when and where, what we're playing, and how the vote stands", () => {
    const mail = reminderMail({ ...base, game: { title: "Super Metroid", platform: "SNES" }, nominations: 4 });
    expect(mail.subject).toBe("Sac Retro Game Club meets Wednesday, December 16");
    expect(mail.paragraphs[0]).toContain("Wednesday, December 16, from 6 PM to 8:30 PM at Arcade Library (");
    expect(mail.paragraphs[1]).toBe("We'll be talking about Super Metroid (SNES), December's game of the month.");
    expect(mail.paragraphs[2]).toBe(
      "We'll also pick January's game together. There are 4 nominations so far, and you can add yours until voting opens at 3 PM that day.",
    );
    expect(mail.links[0].url).toBe("https://sacretrogame.club/");
  });

  it("leaves out the game when none was picked, and invites the first nomination", () => {
    const mail = reminderMail({ ...base, game: null, nominations: 0 });
    expect(mail.paragraphs).toHaveLength(2);
    expect(mail.paragraphs[1]).toContain("Nobody has nominated a game yet, so yours could be the first. You can add one until");
    expect(reminderMail({ ...base, game: null, nominations: 1 }).paragraphs[1]).toContain("There is 1 nomination so far");
  });
});

describe("votingMail", () => {
  it("says when voting closes", () => {
    const mail = votingMail(gotmCycle(new Date("2026-12-16T17:30:00-08:00")), 4);
    expect(mail.subject).toBe("Voting is open for January's game of the month");
    expect(mail.paragraphs[0]).toContain("Rank the 4 nominations by 8:15 PM.");
  });
});

describe("winnerMail", () => {
  it("names the winner with the deciding round", () => {
    const noms = [nom("a", "Chrono Trigger"), nom("b", "EarthBound", { nominator: "Bo" }), nom("c", "Super Metroid")];
    const { result } = gotmResults(noms, [["b"], ["b"], ["a", "b"], ["c", "a"], ["a"]]);
    const mail = winnerMail("2027-01", noms[0], result);
    expect(mail.subject).toBe("January's game of the month is Chrono Trigger");
    expect(mail.paragraphs[0]).toBe(
      "Chrono Trigger (SNES, 1995), nominated by Ana, won the club vote at the December meetup with 3 of 5 ballots after 2 rounds.",
    );
    expect(mail.paragraphs[1]).toContain("We'll talk about it at the January meetup.");
    expect(mail.links).toHaveLength(1);
  });

  it("leaves out the count when there is no result to go with it", () => {
    const mail = winnerMail("2027-01", nom("a", "Chrono Trigger"), null);
    expect(mail.paragraphs[0]).toBe("Chrono Trigger (SNES, 1995), nominated by Ana, won the club vote at the December meetup.");
  });

  it("links the game's info page only when it is a plain web link, and keeps the subject on one line", () => {
    const { result } = gotmResults([nom("a", "x")], [["a"]]);
    const linked = winnerMail("2027-01", nom("a", "Chrono\nTrigger", { infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger" }), result);
    expect(linked.subject).toBe("January's game of the month is Chrono Trigger");
    expect(linked.links[1]).toEqual({ label: "Read about the game", url: "https://en.wikipedia.org/wiki/Chrono_Trigger" });
    expect(winnerMail("2027-01", nom("a", "x", { infoUrl: "javascript:alert(1)" }), result).links).toHaveLength(1);
  });
});

describe("renderMail", () => {
  const mail = {
    subject: "Hi",
    paragraphs: [`<b>Bo</b> & "friends"`],
    links: [
      { label: "Vote now", url: "https://sacretrogame.club/game-of-the-month" },
      { label: "More", url: "https://example.com/?a=1&b=<2>" },
    ],
  };
  const out = renderMail(mail, "https://sacretrogame.club/unsubscribe?token=abc");

  it("ends the text with the links and the unsubscribe link", () => {
    expect(out.text).toContain(`<b>Bo</b> & "friends"\n\nVote now: https://sacretrogame.club/game-of-the-month\nMore: `);
    expect(out.text.endsWith("Unsubscribe: https://sacretrogame.club/unsubscribe?token=abc")).toBe(true);
  });

  it("escapes what members typed in the HTML", () => {
    expect(out.html).toContain("&lt;b&gt;Bo&lt;/b&gt; &amp; &quot;friends&quot;");
    expect(out.html).not.toContain("<b>");
    expect(out.html).toContain(`href="https://example.com/?a=1&amp;b=&lt;2&gt;"`);
    expect(out.html).toContain(`href="https://sacretrogame.club/unsubscribe?token=abc"`);
  });
});
