import Link from "next/link";
import { redirect } from "next/navigation";
import { emailConfigured } from "@/lib/auth/email";
import { oauthConfigured } from "@/lib/auth/oauth";
import { getUser } from "@/lib/auth/session";
import { safeNext } from "@/lib/auth/tokens";
import { getIdentities, type Provider } from "@/lib/auth/users";
import { GameDescriptionForm } from "@/components/GameDescriptionForm";
import { HowToPlayForm } from "@/components/HowToPlayForm";
import { RaGamesForm } from "@/components/RaGamesForm";
import { finishMonths, getRaAccount, playingMonth } from "@/lib/finishers";
import { monthName } from "@/lib/gotm";
import { pickForMonth } from "@/lib/game-picks";
import { getDescription, getGuideState, storedWinner } from "@/lib/gotm-db";
import { winnerMailTimes } from "@/lib/mail-schedule";
import { TZ } from "@/lib/meeting";
import { raConfigured, raGameIdFromUrl, raProfileUrl } from "@/lib/retroachievements";
import { countSent, getEmailSettings } from "@/lib/subscribers";

export const metadata = { title: "Account | Sac Retro Game Club" };

const PROVIDER_NAMES: Record<Provider, string> = { discord: "Discord", google: "Google", email: "Email link" };

const MESSAGES: Record<string, { text: string; error?: boolean }> = {
  saved: { text: "Name saved." },
  linked: { text: "Sign-in option added. You can use it next time." },
  "bad-name": { text: "Names need 1 to 40 characters.", error: true },
  "linked-elsewhere": {
    text: "That sign-in already belongs to a different account, so it wasn't added. Sign out and use it to reach that account.",
    error: true,
  },
  "emails-on": { text: "Club emails are on. Every one has an unsubscribe link." },
  "emails-off": { text: "Club emails are off." },
  "emails-no-address": { text: "Add an email address first, under Ways to sign in.", error: true },
  "ra-linked": { text: "RetroAchievements linked. Games of the month you've beaten are on the leaderboard." },
  "ra-checked": { text: "Checked RetroAchievements. The leaderboard is up to date." },
  "ra-unlinked": { text: "RetroAchievements unlinked. Games it already found stay on the leaderboard." },
  "ra-unknown": { text: "RetroAchievements has no user by that name.", error: true },
  "ra-taken": { text: "That RetroAchievements account is already linked to another member.", error: true },
  "ra-down": { text: "Couldn't reach RetroAchievements. Try again in a bit.", error: true },
  "ra-busy": { text: "That's a lot of checks. Try again in a few minutes.", error: true },
};

/** For hosts: the game picked at the last meetup, its "how to play" guide, and where its winner email stands. */
async function winnerGuide() {
  const month = playingMonth();
  const { winner } = await storedWinner(month);
  if (!winner) return null;
  const [guide, sent] = await Promise.all([getGuideState(month), countSent(`winner:${month}:`)]);
  const times = winnerMailTimes(month);
  const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const status =
    // A draft handed in by a host's script fills the box until a host saves a guide.
    (guide.draft && !guide.saved ? "This is a draft and has not been saved, so it isn't going out yet. Check it, then save. " : "") +
    (sent
      ? `The winner email has gone to ${sent} ${sent === 1 ? "member" : "members"}. Changes only reach members who get it later.`
      : new Date() >= times.givenUp
        ? "The winner email for this game is no longer going out."
        : `The winner email waits for a saved guide until ${day(times.withoutGuide)}, then goes out without one. ` +
          `Once this is saved, it goes out on the next visit to the homepage, from 9 AM on ${day(times.withGuide)}.`);
  return { month, title: winner.title, stored: guide.saved ?? guide.draft ?? "", status };
}

/** For hosts: the game on the homepage card and the description saved for it. */
async function cardGame() {
  const month = playingMonth();
  const [pick, description] = await Promise.all([pickForMonth(month), getDescription(month)]);
  return pick && { month, title: pick.title, stored: description ?? "" };
}

export default async function Account(props: PageProps<"/account">) {
  const user = await getUser();
  if (!user) redirect("/sign-in?next=/account");
  const params = await props.searchParams;
  const welcome = Boolean(params.welcome) || !user.displayName;
  const next = typeof params.next === "string" ? safeNext(params.next) : null;
  const ra = typeof params.ra === "string" ? `ra-${params.ra}` : null;
  const emails = typeof params.emails === "string" ? `emails-${params.emails}` : null;
  const code = [params.error, params.saved && "saved", params.linked && "linked", ra, emails].find((v) => typeof v === "string");
  const message = code ? MESSAGES[code] : null;
  const [linked, mail, raAccount, hostMonths, guide, card] = await Promise.all([
    getIdentities(user.id),
    getEmailSettings(user.id),
    getRaAccount(user.id),
    user.isAdmin && raConfigured() ? finishMonths() : [],
    user.isAdmin && emailConfigured() ? winnerGuide() : null,
    user.isAdmin ? cardGame() : null,
  ]);
  const linkable = (["discord", "google"] as const).filter((p) => !linked.includes(p) && oauthConfigured(p));

  return (
    <div className="flex max-w-md flex-col gap-10">
      <section>
        <h1 className="font-pixel text-4xl leading-tight">{welcome ? "Welcome!" : "Your account"}</h1>
        {message && (
          <p role={message.error ? "alert" : "status"} className={`mt-3 border-l-4 pl-3 ${message.error ? "border-red" : "border-green"}`}>
            {message.text}
          </p>
        )}
      </section>

      <section>
        <form method="post" action="/api/account">
          {next && <input type="hidden" name="next" value={next} />}
          <label htmlFor="name" className="font-pixel text-2xl">
            {welcome ? "Pick a display name" : "Display name"}
          </label>
          <p className="mb-3 text-muted">Other members see this next to your nominations and in the list of who voted.</p>
          <div className="flex flex-wrap gap-3">
            <input
              id="name"
              name="name"
              required
              maxLength={40}
              autoComplete="nickname"
              defaultValue={user.displayName}
              className="min-w-0 flex-1 basis-56 border-[3px] border-ink bg-field px-3 py-2 font-pixel text-xl"
            />
            <button type="submit" className="pixel-btn bg-yellow">{welcome ? "Continue" : "Save"}</button>
          </div>
        </form>
      </section>

      <section>
        <h2 className="font-pixel text-2xl">Ways to sign in</h2>
        <ul className="mt-2 list-inside list-disc">
          {linked.map((p) => <li key={p}>{PROVIDER_NAMES[p]}</li>)}
        </ul>
        {(linkable.length > 0 || (!linked.includes("email") && emailConfigured())) && (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-muted">Add another way to reach this same account:</p>
            {linkable.map((p) => (
              <a key={p} href={`/api/auth/${p}?next=/account`} className="pixel-btn bg-field text-center">
                Add {PROVIDER_NAMES[p]}
              </a>
            ))}
            {!linked.includes("email") && emailConfigured() && (
              <form method="post" action="/api/auth/email" className="flex flex-wrap gap-3">
                <input type="hidden" name="next" value="/account" />
                <label htmlFor="email" className="sr-only">Email address</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="min-w-0 flex-1 basis-56 border-[3px] border-ink bg-field px-3 py-2"
                />
                <button type="submit" className="pixel-btn bg-field">Add email</button>
              </form>
            )}
          </div>
        )}
      </section>

      {emailConfigured() && (
        <section id="emails" className="scroll-mt-6">
          <h2 className="font-pixel text-2xl">Club emails</h2>
          {mail.subscribed ? (
            <>
              <p className="mt-2">
                On, going to <strong className="break-all">{mail.email}</strong>: a reminder a week before each
                meetup, a note when game of the month voting opens, and the winner soon after, with ways to play it.
              </p>
              <form method="post" action="/api/account/emails" className="mt-4">
                <input type="hidden" name="action" value="off" />
                <button type="submit" className="pixel-btn bg-field">Turn off emails</button>
              </form>
            </>
          ) : (
            <>
              <p className="mt-2 text-muted">
                Keep up with the club without Discord: a reminder a week before each meetup, a note when game
                of the month voting opens, and the winner soon after, with ways to play it. Three emails a month,
                each with an unsubscribe link.
              </p>
              {mail.email ? (
                <form method="post" action="/api/account/emails" className="mt-4">
                  <input type="hidden" name="action" value="on" />
                  <p className="mb-3">
                    They&apos;ll go to <strong className="break-all">{mail.email}</strong>.
                  </p>
                  <button type="submit" className="pixel-btn bg-yellow">Email me</button>
                </form>
              ) : (
                <p className="mt-3">
                  This account has no email address yet. Add one under <strong>Ways to sign in</strong> above, then
                  come back here.
                </p>
              )}
            </>
          )}
        </section>
      )}

      {raConfigured() && (
        <section>
          <h2 className="font-pixel text-2xl">RetroAchievements</h2>
          {raAccount ? (
            <>
              <p className="mt-2">
                Linked to{" "}
                <a href={raProfileUrl(raAccount.username)} target="_blank" rel="noreferrer" className="font-bold underline">
                  {raAccount.username}
                </a>
                . Your progress on this month&apos;s game, and the games of the month you beat, show up on the{" "}
                <Link href="/game-of-the-month/leaderboard" className="underline">leaderboard</Link> by themselves.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <form method="post" action="/api/account/retroachievements">
                  <input type="hidden" name="action" value="check" />
                  <button type="submit" className="pixel-btn bg-field">Check now</button>
                </form>
                <form method="post" action="/api/account/retroachievements">
                  <input type="hidden" name="action" value="unlink" />
                  <button type="submit" className="pixel-btn bg-field">Unlink</button>
                </form>
              </div>
            </>
          ) : (
            <form method="post" action="/api/account/retroachievements">
              <input type="hidden" name="action" value="link" />
              <p className="mb-3 mt-2 text-muted">
                Link your account and your progress on this month&apos;s game (including your latest achievement),
                and the games of the month you beat, show up on the{" "}
                <Link href="/game-of-the-month/leaderboard" className="underline">leaderboard</Link> by themselves.
                The site only reads your public awards and progress, and shows your RetroAchievements username there.
              </p>
              <label htmlFor="ra-username" className="sr-only">RetroAchievements username</label>
              <div className="flex flex-wrap gap-3">
                <input
                  id="ra-username"
                  name="username"
                  required
                  maxLength={32}
                  autoComplete="off"
                  placeholder="Username"
                  className="min-w-0 flex-1 basis-56 border-[3px] border-ink bg-field px-3 py-2"
                />
                <button type="submit" className="pixel-btn bg-field">Link</button>
              </div>
            </form>
          )}
        </section>
      )}

      {(hostMonths.length > 0 || guide || card) && (
        <section className="border-[3px] border-dashed border-ink p-4">
          <h2 className="mb-2 font-pixel text-xl">Host controls</h2>
          {card && (
            <div className="mb-6">
              <GameDescriptionForm month={card.month} title={card.title} stored={card.stored} />
            </div>
          )}
          {guide && (
            <div className="mb-6">
              <p className="mb-4 text-sm text-muted">
                Ways to play the game of the month, sent with the winner email. Write it like a Discord post:
                headings, **bold**, bullets, and links all carry over, so the same post works in both places.
              </p>
              <HowToPlayForm
                month={guide.month}
                label={`How to play ${guide.title}`}
                stored={guide.stored}
                status={guide.status}
              />
            </div>
          )}
          {hostMonths.length > 0 && (
            <>
              <p className="text-sm text-muted">
                RetroAchievements sets that count toward the{" "}
                <Link href="/game-of-the-month/leaderboard" className="underline">leaderboard</Link>. Use game numbers or
                retroachievements.org/game links, separated by commas.
              </p>
              <div className="mt-4 flex flex-col gap-5">
                {hostMonths.map((m) => {
                  const fixed = m.pick.achievementsUrl ? raGameIdFromUrl(m.pick.achievementsUrl) : null;
                  return (
                    <RaGamesForm
                      key={m.key}
                      month={m.key}
                      label={`${monthName(m.key)} ${m.key.slice(0, 4)}: ${m.pick.title}`}
                      stored={m.raGameIds.filter((id) => id !== fixed)}
                      fixed={fixed}
                    />
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      <section>
        <form method="post" action="/api/auth/sign-out">
          <button type="submit" className="pixel-btn bg-field">Sign out</button>
        </form>
      </section>
    </div>
  );
}
