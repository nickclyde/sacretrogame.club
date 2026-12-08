import Image from "next/image";
import Link from "next/link";
import { RemoveBringing } from "@/components/RemoveBringing";
import { RsvpForm } from "@/components/RsvpForm";
import { VenueMap } from "@/components/VenueMap";
import { DISCORD_INVITE_URL } from "@/data/club";
import { isBoxArt } from "@/data/games";
import { directionsUrl, fullAddress } from "@/data/libraries";
import { MEETINGS, MEETING_LIBRARY } from "@/data/meeting";
import { getUser } from "@/lib/auth/session";
import { calendarLinks } from "@/lib/calendar";
import { countFinishers, syncRaLater } from "@/lib/finishers";
import { pickForMonth } from "@/lib/game-picks";
import { monthKey } from "@/lib/gotm";
import { syncCycle } from "@/lib/gotm-announce";
import { currentCycle } from "@/lib/gotm-db";
import { TZ, nextMeeting, ruleFor } from "@/lib/meeting";
import { sendDueMailLater } from "@/lib/mail-schedule";
import { headcount, listRsvps, rsvpSummary } from "@/lib/rsvp";

// The next meeting date depends on the current time.
export const dynamic = "force-dynamic";

const ORDINALS = ["1st", "2nd", "3rd", "4th"];

export default async function Home() {
  const { start, end } = nextMeeting(MEETINGS);
  const date = start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const weekday = start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" });
  const hour = (d: Date) =>
    d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: d.getUTCMinutes() ? "2-digit" : undefined });
  const month = monthKey(start);
  const rule = ruleFor(MEETINGS, month);
  const calendar = calendarLinks();
  const [game, cycle, finished, rsvps, user] = await Promise.all([
    pickForMonth(month),
    currentCycle(),
    countFinishers(month),
    listRsvps(month),
    getUser(),
  ]);
  const turnout = rsvpSummary(rsvps);
  const mine = user ? rsvps.find((r) => r.userId === user.id) : undefined;
  syncRaLater();
  // Any visit here opens the vote on time too, not only a visit to the game of the month page.
  await syncCycle(cycle);
  sendDueMailLater(cycle);

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-x-8 gap-y-4 sm:flex-row-reverse sm:items-center sm:justify-between">
        <Image
          src="/logo.gif"
          alt="Sac Retro Game Club logo"
          width={192}
          height={192}
          unoptimized
          preload
          className="shrink-0 [image-rendering:pixelated]"
        />
        <div>
          <h1 className="font-pixel text-4xl leading-tight sm:text-5xl">
            Come play with us<span aria-hidden className="blink">_</span>
          </h1>
          <p className="mt-3 max-w-[60ch]">
            Sac Retro Game Club is a community for retro gaming fans in Sacramento and beyond: original
            hardware, emulation, FPGA, arcades, buy/sell/trade, and monthly game picks. We hang out on
            Discord and get together in person once a month.
          </p>
          <p className="mt-6">
            <a href={DISCORD_INVITE_URL} target="_blank" rel="noreferrer" className="pixel-btn inline-block bg-yellow text-xl">
              Join the Discord
            </a>
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-pixel text-2xl">Next meetup</h2>
        <div className="pixel-box mb-6 p-5">
          <p className="font-pixel text-3xl leading-tight">{date}</p>
          <p className="font-pixel text-2xl text-purple">{hour(start)} to {hour(end)}</p>
          <p className="mt-3 font-bold">{MEETING_LIBRARY.name}</p>
          <p>{fullAddress(MEETING_LIBRARY)}</p>
          <p className="mt-3">
            <a className="font-bold underline" href={directionsUrl(MEETING_LIBRARY)} target="_blank" rel="noreferrer">
              Get directions
            </a>
          </p>
          <p className="mt-3 max-w-[60ch]">
            Put our meetups on your calendar:{" "}
            <a className="font-bold underline" href={calendar.webcal}>Apple Calendar or Outlook</a>
            {" or "}
            <a className="font-bold underline" href={calendar.google} target="_blank" rel="noreferrer">Google Calendar</a>.
            <p className="text-sm">
              We meet on the {ORDINALS[rule.week - 1]} {weekday} of every month.
            </p>
          </p>
        </div>
        <VenueMap library={MEETING_LIBRARY} />

      </section>

      <section id="rsvp">
        <h2 className="mb-1 font-pixel text-2xl">RSVPs</h2>
        <p className="mb-4 max-w-[60ch]">
          {headcount(turnout) ? (
            <>
              <strong>{headcount(turnout)}</strong> for {date}.
            </>
          ) : (
            "Nobody has said they're coming yet."
          )}{" "}
          Tell us if you&apos;re coming and what you&apos;re bringing, so the hosts know how many to expect and
          nobody hauls a second CRT.
        </p>
        {!user ? (
          <>
            {/* Names are for members, so a visitor gets the gear on its own. */}
            {turnout.gear.length > 0 && (
              <div className="mb-5">
                <p className="font-bold">On the tables so far</p>
                <ul className="mt-1 list-inside list-disc">
                  {turnout.gear.map((g, i) => <li key={i}>{g}</li>)}
                </ul>
              </div>
            )}
            <p>
              <Link href={`/sign-in?next=${encodeURIComponent("/#rsvp")}`} className="pixel-btn inline-block bg-yellow text-xl">
                Sign in to RSVP
              </Link>
            </p>
            <p className="mt-3 text-sm text-muted">Members can see who&apos;s coming once they sign in.</p>
          </>
        ) : (
          <>
            {user.displayName ? (
              <RsvpForm month={month} answer={mine?.answer ?? null} bringing={mine?.bringing ?? null} />
            ) : (
              <p>
                <Link href={`/account?next=${encodeURIComponent("/#rsvp")}`} className="font-bold underline">
                  Pick a display name
                </Link>{" "}
                to RSVP.
              </p>
            )}
            {(["going", "maybe"] as const).map((answer) => {
              const group = rsvps.filter((r) => r.answer === answer);
              if (group.length === 0) return null;
              return (
                <div key={answer} className="mt-5">
                  <h3 className="mb-2 font-pixel text-xl">
                    {answer === "going" ? "Going" : "Maybe"} ({group.length})
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {group.map((r) => (
                      <li key={r.userId} className="flex flex-wrap items-baseline gap-x-3 border-[3px] border-ink bg-field px-3 py-2">
                        <span className="font-bold">{r.name}</span>
                        {r.bringing && <span className="min-w-0 break-words">Bringing: {r.bringing}</span>}
                        {r.bringing && user.isAdmin && <RemoveBringing month={month} userId={r.userId} name={r.name} />}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {rsvps.some((r) => r.answer === "no") && (
              <p className="mt-5 text-sm text-muted">
                Can&apos;t make it: {rsvps.filter((r) => r.answer === "no").map((r) => r.name).join(", ")}
              </p>
            )}
          </>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-pixel text-2xl">Game of the month</h2>
        {game && (
          <div className="pixel-box mb-6 p-5">
            {game.image && (
              <Image
                {...game.image}
                alt=""
                unoptimized={isBoxArt(game.image)} // Wikimedia throttles the optimizer, see Cover.
                className={`mb-4 h-auto w-full ${!isBoxArt(game.image)
                  ? "logo-plate max-w-[320px]"
                  : `border-[3px] border-ink ${game.image.height > game.image.width ? "max-w-[200px]" : "max-w-[280px]"}`
                  }`}
              />
            )}
            <p className="font-pixel text-3xl leading-tight">{game.title}</p>
            <p className="font-pixel text-2xl text-purple">{game.platform}</p>
            {game.nominator && <p className="mt-1 text-sm text-muted">Picked by club vote, nominated by {game.nominator}</p>}
            <p className="mt-3 max-w-[60ch]">
              This is the game we&apos;ll be talking about at the next meetup. Any way of playing is
              encouraged:{" "}
              {game.mod ? (
                <>
                  original hardware, emulation, or even something like{" "}
                  <a className="underline" href={game.mod.url} target="_blank" rel="noreferrer">{game.mod.label}</a>.
                </>
              ) : (
                "original hardware or emulation."
              )}
            </p>
            <p className="mt-3 max-w-[60ch]">
              Play however makes it the most fun. Don&apos;t be afraid of guides or save states!
            </p>
            {game.achievementsUrl && (
              <p className="mt-3 max-w-[60ch]">
                For bonus points, link your emulator to{" "}
                <a className="underline" href={game.achievementsUrl} target="_blank" rel="noreferrer">RetroAchievements</a>{" "}
                to show off your completion!
              </p>
            )}
            {game.aboutUrl && (
              <p className="mt-3">
                <a className="font-bold underline" href={game.aboutUrl} target="_blank" rel="noreferrer">
                  Read about the game on {game.aboutSite ?? "Wikipedia"}
                </a>
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
              <Link href="/game-of-the-month/leaderboard" className="pixel-btn inline-block bg-yellow text-xl">
                🏁 Leaderboard
              </Link>
              <span>
                {finished === 0
                  ? "Nobody has finished it yet. Be the first!"
                  : `${finished} ${finished === 1 ? "member has" : "members have"} finished it.`}
              </span>
            </div>
          </div>
        )}
        <p className="max-w-[60ch]">
          {cycle.phase === "nominating" ? (
            <>
              The club picks each month&apos;s game together. Nominations for the next one are open, and we
              vote at the meetup.{" "}
              <Link href="/game-of-the-month" className="font-bold underline">Nominate a game</Link>
            </>
          ) : (
            <>
              Voting for the next game is happening now.{" "}
              <Link href="/game-of-the-month" className="font-bold underline">Watch the results live</Link>
            </>
          )}
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-pixel text-2xl">Not on Discord?</h2>
        <p className="max-w-[60ch]">
          Get an email a week before each meetup, when game of the month voting opens, and when the winner is picked.{" "}
          <Link href="/account#emails" className="font-bold underline">Sign up for club emails</Link>
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-pixel text-2xl">Questions?</h2>
        <p className="max-w-[60ch]">
          Feel free to reach out to <Link href="mailto:admin@sacretrogame.club" className="font-bold underline">admin@sacretrogame.club</Link> with any questions or suggestions!
        </p>
      </section>
    </div>
  );
}
