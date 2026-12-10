import Image from "next/image";
import Link from "next/link";
import { DISCORD_INVITE_URL } from "@/data/club";
import { isBoxArt } from "@/data/games";
import { fullAddress } from "@/data/libraries";
import { MEETINGS, MEETING_LIBRARY } from "@/data/meeting";
import { getUser } from "@/lib/auth/session";
import { countFinishers, syncRaLater } from "@/lib/finishers";
import { pickForMonth } from "@/lib/game-picks";
import { monthKey } from "@/lib/gotm";
import { syncCycle } from "@/lib/gotm-announce";
import { currentCycle, getDescription } from "@/lib/gotm-db";
import { meetupDate, meetupHour, nextMeeting } from "@/lib/meeting";
import { sendDueMailLater } from "@/lib/mail-schedule";
import { headcount, listRsvps, rsvpSummary } from "@/lib/rsvp";

// The next meeting date depends on the current time.
export const dynamic = "force-dynamic";

const MY_ANSWER = { going: "You're going.", maybe: "You're a maybe.", no: "You can't make it." };
const NEXT_GAME = { nominating: "Nominate the next game", voting: "Vote on the next game", closed: "See the next game" };

export default async function Home() {
  const { start, end } = nextMeeting(MEETINGS);
  const date = meetupDate(start);
  const month = monthKey(start);
  const [game, description, cycle, finished, rsvps, user] = await Promise.all([
    pickForMonth(month),
    getDescription(month),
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

      {/* Links to /#rsvp in emails and Discord posts sent before the meetup page existed land here. */}
      <section id="rsvp" className="scroll-mt-6">
        <h2 className="mb-3 font-pixel text-2xl">Next meetup</h2>
        <div className="pixel-box p-5">
          <p className="font-pixel text-3xl leading-tight">{date}</p>
          <p className="font-pixel text-2xl text-purple">{meetupHour(start)} to {meetupHour(end)}</p>
          <p className="mt-3">
            <span className="font-bold">{MEETING_LIBRARY.name}</span>, {fullAddress(MEETING_LIBRARY)}
          </p>
          <p className="mt-3">
            {headcount(turnout) ? <><strong>{headcount(turnout)}</strong> so far.</> : "Nobody has said they're coming yet."}
            {mine && ` ${MY_ANSWER[mine.answer]}`}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/meetup#rsvp" className="pixel-btn inline-block bg-yellow text-xl">
              {mine ? "Change my RSVP" : "RSVP"}
            </Link>
            <Link href="/meetup" className="font-bold underline">Directions and who&apos;s coming</Link>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-pixel text-2xl">Game of the month</h2>
        {game ? (
          <div className="pixel-box p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {game.image && (
                <Image
                  {...game.image}
                  alt=""
                  unoptimized={isBoxArt(game.image)} // Wikimedia throttles the optimizer, see Cover.
                  className={`h-auto w-full shrink-0 ${!isBoxArt(game.image)
                    ? "logo-plate max-w-[240px]"
                    : `border-[3px] border-ink ${game.image.height > game.image.width ? "max-w-[120px]" : "max-w-[180px]"}`
                    }`}
                />
              )}
              <div className="min-w-0">
                <p className="font-pixel text-3xl leading-tight">{game.title}</p>
                <p className="font-pixel text-2xl text-purple">{game.platform}</p>
                {game.nominator && <p className="mt-1 text-sm text-muted">Picked by club vote, nominated by {game.nominator}</p>}
              </div>
            </div>
            {/* A host writes this on the account page. */}
            {description && <p className="mt-4 max-w-[60ch]">{description}</p>}
            {game.mod && (
              <p className="mt-3 max-w-[60ch]">
                Play it any way you like, even{" "}
                <a className="underline" href={game.mod.url} target="_blank" rel="noreferrer">{game.mod.label}</a>.
              </p>
            )}
            {(game.aboutUrl || game.achievementsUrl) && (
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                {game.aboutUrl && (
                  <a className="font-bold underline" href={game.aboutUrl} target="_blank" rel="noreferrer">
                    About the game on {game.aboutSite ?? "Wikipedia"}
                  </a>
                )}
                {game.achievementsUrl && (
                  <a className="font-bold underline" href={game.achievementsUrl} target="_blank" rel="noreferrer">
                    RetroAchievements
                  </a>
                )}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-3">
              <Link href="/game-of-the-month/leaderboard" className="pixel-btn inline-block bg-yellow text-xl">
                🏁 Leaderboard
              </Link>
              <Link href="/game-of-the-month" className="pixel-btn inline-block bg-field text-xl">
                {NEXT_GAME[cycle.phase]}
              </Link>
            </div>
            {finished > 0 && (
              <p className="mt-4 text-sm text-muted">
                {finished} {finished === 1 ? "member has" : "members have"} finished it.
              </p>
            )}
          </div>
        ) : (
          <p className="max-w-[60ch]">
            The club picks each month&apos;s game together, and we vote at the meetup.{" "}
            <Link href="/game-of-the-month" className="font-bold underline">{NEXT_GAME[cycle.phase]}</Link>
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-1 font-pixel text-2xl">Retro spots around Sacramento</h2>
        <p className="max-w-[60ch]">
          Game stores, arcades, and repair shops worth the drive, with tips from club members.{" "}
          <Link href="/map" className="font-bold underline">See the retro map</Link>
        </p>
      </section>

    </div>
  );
}
