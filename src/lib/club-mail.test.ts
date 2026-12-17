import { describe, expect, it } from "vitest";
import { MEETING_LIBRARY } from "@/data/meeting";
import { renderMail, reminderMail, votingMail, winnerMail } from "./club-mail";
import { gotmCycle, gotmResults, type Nomination } from "./gotm";
import { parseGuide } from "./guide";

const nom = (id: string, title: string, extra: Partial<Nomination> = {}): Nomination => ({
  id, userId: "u", nominator: "Ana", wikidataId: null, title, platform: "SNES", year: 1995, cover: null, infoUrl: null, pitch: null, hltbId: null, beat: null, ...extra,
});

describe("reminderMail", () => {
  const cycle = gotmCycle(new Date("2026-12-14T09:00:00-08:00"));
  const base = { meeting: cycle.meeting, library: MEETING_LIBRARY, cycle, going: 0 };

  it("says when and where, what we're playing, and how the vote stands", () => {
    const mail = reminderMail({ ...base, game: { title: "Super Metroid", platform: "SNES" }, nominations: 4 });
    expect(mail.subject).toBe("Sac Retro Game Club meets Wednesday, December 16");
    expect(mail.paragraphs[0]).toContain("Wednesday, December 16, from 6 PM to 8:30 PM at Arcade Library (");
    expect(mail.paragraphs[1]).toBe("We'll be talking about Super Metroid (SNES), the current game of the month.");
    expect(mail.paragraphs[2]).toBe(
      "We'll also pick the next game together. There are 4 nominations so far, and you can add yours until voting opens at 3 PM that day.",
    );
    expect(mail.paragraphs[3]).toBe("Let us know if you're coming, and what you're bringing.");
    expect(mail.links[0]).toEqual({ label: "RSVP", url: "https://sacretrogame.club/meetup#rsvp" });
  });

  it("says how many members are going", () => {
    const going = (n: number) => reminderMail({ ...base, game: null, nominations: 0, going: n }).paragraphs[2];
    expect(going(1)).toBe("1 member is going so far. Let us know if you're coming, and what you're bringing.");
    expect(going(5)).toContain("5 members are going so far.");
  });

  it("leaves out the game when none was picked, and invites the first nomination", () => {
    const mail = reminderMail({ ...base, game: null, nominations: 0 });
    expect(mail.paragraphs).toHaveLength(3);
    expect(mail.paragraphs[1]).toContain("Nobody has nominated a game yet, so yours could be the first. You can add one until");
    expect(reminderMail({ ...base, game: null, nominations: 1 }).paragraphs[1]).toContain("There is 1 nomination so far");
  });
});

describe("votingMail", () => {
  it("says when voting closes", () => {
    const mail = votingMail(gotmCycle(new Date("2026-12-16T17:30:00-08:00")), 4);
    expect(mail.subject).toBe("Voting is open for the next game of the month");
    expect(mail.paragraphs[0]).toContain("Rank the 4 nominations by 8:15 PM.");
  });
});

describe("winnerMail", () => {
  it("names the winner with the deciding round", () => {
    const noms = [nom("a", "Chrono Trigger"), nom("b", "EarthBound", { nominator: "Bo" }), nom("c", "Super Metroid")];
    const { result } = gotmResults(noms, [["b"], ["b"], ["a", "b"], ["c", "a"], ["a"]]);
    const mail = winnerMail("2027-01", noms[0], result);
    expect(mail.subject).toBe("The new game of the month is Chrono Trigger");
    expect(mail.paragraphs[0]).toBe(
      "Chrono Trigger (SNES, 1995), nominated by Ana, won the club vote at the Dec 16 meetup with 3 of 5 ballots after 2 rounds.",
    );
    expect(mail.paragraphs[1]).toContain("Start playing now, we'll talk about it at the Jan 20 meetup.");
    expect(mail.links).toHaveLength(1);
  });

  it("leaves out the count when there is no result to go with it", () => {
    const mail = winnerMail("2027-01", nom("a", "Chrono Trigger"), null);
    expect(mail.paragraphs[0]).toBe("Chrono Trigger (SNES, 1995), nominated by Ana, won the club vote at the Dec 16 meetup.");
  });

  it("links the game's info page only when it is a plain web link, and keeps the subject on one line", () => {
    const { result } = gotmResults([nom("a", "x")], [["a"]]);
    const linked = winnerMail("2027-01", nom("a", "Chrono\nTrigger", { infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger" }), result);
    expect(linked.subject).toBe("The new game of the month is Chrono Trigger");
    expect(linked.links[1]).toEqual({ label: "Read about the game", url: "https://en.wikipedia.org/wiki/Chrono_Trigger" });
    expect(winnerMail("2027-01", nom("a", "x", { infoUrl: "javascript:alert(1)" }), result).links).toHaveLength(1);
  });

  it("quotes the Wikipedia introduction with credit, in place of the link to it", () => {
    const game = nom("a", "Chrono Trigger", { infoUrl: "https://en.wikipedia.org/wiki/Chrono_Trigger" });
    const mail = winnerMail("2027-01", game, null, { intro: ["A 1995 role-playing game.", "It sold well."] });
    expect(mail.links).toHaveLength(1);
    expect(mail.sections).toHaveLength(1);
    const text = renderMail(mail, "https://sacretrogame.club/unsubscribe?token=abc").text;
    expect(text).toContain(
      "About the game\n\nA 1995 role-playing game.\n\nIt sold well.\n\n" +
        "From Wikipedia (https://en.wikipedia.org/wiki/Chrono_Trigger), under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).",
    );
    // An introduction with nowhere to credit it to is left out.
    expect(winnerMail("2027-01", nom("a", "x"), null, { intro: ["Text."] }).sections).toHaveLength(0);
  });

  it("adds the host's guide under its own heading, or the guide's", () => {
    const plain = winnerMail("2027-01", nom("a", "Chrono Trigger"), null, { guide: parseGuide("**SNES**: the original.") });
    expect(plain.paragraphs[1]).toContain("Some of the ways to play are below.");
    expect(plain.sections).toEqual([{ heading: "How to play", blocks: parseGuide("**SNES**: the original.") }]);
    const titled = winnerMail("2027-01", nom("a", "Chrono Trigger"), null, { guide: parseGuide("## HOW TO PLAY\n- SNES") });
    expect(titled.sections![0].heading).toBeUndefined();
    expect(winnerMail("2027-01", nom("a", "x"), null, { guide: [] }).paragraphs[1]).not.toContain("below");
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

  it("puts sections after the links, with their small print", () => {
    const withSection = renderMail(
      { ...mail, sections: [{ heading: "How <to> play", blocks: parseGuide("- **SNES**"), note: [{ text: "From me." }] }] },
      "https://sacretrogame.club/unsubscribe?token=abc",
    );
    expect(withSection.text).toContain("\n\nHow <to> play\n\n- SNES\n\nFrom me.\n\n--\n");
    expect(withSection.text.indexOf("More: ")).toBeLessThan(withSection.text.indexOf("How <to> play"));
    expect(withSection.html).toContain("How &lt;to&gt; play</p>");
    expect(withSection.html).toContain("<li style=\"margin:0 0 4px\"><strong>SNES</strong></li></ul>");
    expect(withSection.html.indexOf("From me.")).toBeLessThan(withSection.html.indexOf("Unsubscribe"));
  });
});
