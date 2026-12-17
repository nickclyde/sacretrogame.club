import Image from "next/image";
import Link from "next/link";
import { AdminControls } from "@/components/AdminControls";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NominateForm, type Prefill } from "@/components/NominateForm";
import { PlayTime } from "@/components/PlayTime";
import { RemoveNomination } from "@/components/RemoveNomination";
import { RoundsChart } from "@/components/RoundsChart";
import { MEETING_LIBRARY } from "@/data/meeting";
import { isBoxArt } from "@/data/games";
import { NOMINATIONS_PER_PERSON } from "@/data/gotm";
import { getUser } from "@/lib/auth/session";
import { pickForMonth } from "@/lib/game-picks";
import { gotmResults, meetupDay, previousKey, type Cover, type Nomination } from "@/lib/gotm";
import { syncCycle } from "@/lib/gotm-announce";
import { currentCycle, getGameBallot, listGameBallots, listNominations, listPastNominations } from "@/lib/gotm-db";
import { TZ } from "@/lib/meeting";
import { sendDueMailLater } from "@/lib/mail-schedule";
import { findPast, nominateAgainPath, pastLabel, summarize, type PastGame } from "@/lib/nomination-history";
import { getGame } from "@/lib/wikidata";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Game of the month | Sac Retro Game Club",
  description: "Nominate games and vote live for the Sac Retro Game Club's next game of the month.",
};

// While voting is open the page refreshes itself so the room can watch results come in.
const LIVE_REFRESH_MS = 5000;

const when = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/** What a "Nominate again" link fills the form with. */
async function prefillFrom(g: PastGame): Promise<Prefill> {
  // Looked up again so the list of platforms is there to pick from.
  const game = g.wikidataId ? await getGame(g.wikidataId).catch(() => null) : null;
  return game ? { game } : { title: g.title, year: g.year, url: g.infoUrl, platform: g.platforms[0] };
}

export default async function GameOfTheMonth(props: PageProps<"/game-of-the-month">) {
  const [params, user, cycle] = await Promise.all([props.searchParams, getUser(), currentCycle()]);
  await syncCycle(cycle);
  sendDueMailLater(cycle);
  const [nominations, ballots, nowPlaying, myBallot, history] = await Promise.all([
    listNominations(cycle.key),
    listGameBallots(cycle.key),
    pickForMonth(previousKey(cycle.key)),
    user ? getGameBallot(cycle.key, user.id) : null,
    listPastNominations(cycle.key),
  ]);
  const { result, labels } = gotmResults(nominations, ballots.map((b) => b.ranking));
  const winner = nominations.find((n) => n.id === result.winner);
  const mine = user ? nominations.filter((n) => n.userId === user.id).length : 0;
  const again = history.find((g) => g.id === params.nominate);
  const canNominate = cycle.phase === "nominating" && user !== null && mine < NOMINATIONS_PER_PERSON;
  const prefill = again && canNominate ? await prefillFrom(again) : null;
  const signIn = `/sign-in?next=${encodeURIComponent(again ? nominateAgainPath(again.id) : "/game-of-the-month")}`;

  return (
    <div className="flex flex-col gap-12">
      {cycle.phase === "nominating" && <AutoRefresh at={cycle.opensAt.toISOString()} />}
      {cycle.phase === "voting" && <AutoRefresh every={LIVE_REFRESH_MS} at={cycle.closesAt.toISOString()} />}

      <section>
        <h1 className="font-pixel text-4xl leading-tight sm:text-5xl">Game of the month</h1>
        <p className="mt-3 max-w-[60ch]">
          Each month the club picks one game to play together, then we talk about it at the meetup. Any way of
          playing is encouraged: original hardware, emulation, FPGA, or a modern port. Play however makes it the most
          fun, and don&apos;t be afraid of guides or save states!
        </p>
      </section>

      {cycle.phase === "nominating" && nowPlaying && (
        <section className="pixel-box flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
          {nowPlaying.image && (
            <Image
              {...nowPlaying.image}
              alt=""
              unoptimized={isBoxArt(nowPlaying.image)} // Wikimedia throttles the optimizer, see Cover.
              className={`h-auto shrink-0 ${
                !isBoxArt(nowPlaying.image)
                  ? "logo-plate w-40"
                  : `border-2 border-ink ${nowPlaying.image.height > nowPlaying.image.width ? "w-20" : "w-28"}`
              }`}
            />
          )}
          <div className="min-w-0">
            <p className="text-muted">Now playing, through the {meetupDay(previousKey(cycle.key))} meetup</p>
            <p className="font-pixel text-2xl leading-tight">{nowPlaying.title}</p>
            <p className="text-sm text-purple">{nowPlaying.platform}</p>
            <p className="mt-4">
              <Link href="/game-of-the-month/leaderboard" className="pixel-btn inline-block bg-yellow text-xl">
                🏁 Leaderboard
              </Link>
            </p>
          </div>
        </section>
      )}

      <section>
        {cycle.phase === "closed" && winner ? (
          <>
            {winner.cover && (
              <Image
                src={winner.cover.src}
                alt=""
                {...heroSize(winner.cover)}
                unoptimized
                preload
                className="mb-4 mt-2 border-[3px] border-ink shadow-[6px_6px_0_var(--yellow)]"
              />
            )}
            <h2 className="font-pixel text-3xl leading-tight sm:text-4xl">
              The new game is <span className="text-purple">{winner.title}</span>
            </h2>
            <p className="mt-3">
              {winner.platform}, nominated by {winner.nominator}. Chosen by {ballots.length} ballot{ballots.length === 1 ? "" : "s"}.
            </p>
            <p className="mt-3">
              Start playing now, we&apos;ll talk about it at the <strong>{meetupDay(cycle.key)}</strong> meetup.
            </p>
          </>
        ) : (
          <>
            <h2 className="font-pixel text-3xl leading-tight sm:text-4xl">Pick the next game</h2>
            <p className="mt-3 max-w-[60ch]">
              {cycle.phase === "nominating" ? (
                <>
                  Nominate up to {NOMINATIONS_PER_PERSON} games you&apos;d like the club to play. Voting opens{" "}
                  <strong>{when(cycle.opensAt)}</strong>, a few hours before the meetup at {MEETING_LIBRARY.name}, and
                  closes at {time(cycle.closesAt)} so we can reveal the winner together. Rank as many nominations as
                  you like: if your favorite gets knocked out, your vote moves to your next pick.
                </>
              ) : cycle.phase === "voting" ? (
                <>
                  Voting is open until <strong>{time(cycle.closesAt)}</strong>. Results below update live. You can
                  change your ballot until voting closes.
                </>
              ) : (
                <>Voting has closed, but no ballots were cast.</>
              )}
            </p>
          </>
        )}

        {cycle.phase === "voting" && (
          <p className="mt-6">
            {user ? (
              <Link href="/game-of-the-month/vote" className="pixel-btn inline-block bg-yellow text-xl">
                {myBallot ? "Change my ballot" : "Vote now"}
              </Link>
            ) : (
              <Link href={`/sign-in?next=${encodeURIComponent("/game-of-the-month/vote")}`} className="pixel-btn inline-block bg-yellow text-xl">
                Sign in to vote
              </Link>
            )}
          </p>
        )}
      </section>

      {user?.isAdmin && (
        <AdminControls phase={cycle.phase} opensAt={when(cycle.opensAt)} closesAt={when(cycle.closesAt)} />
      )}

      {cycle.phase !== "nominating" && ballots.length > 0 && (
        <section>
          <h2 className="mb-1 font-pixel text-2xl">{cycle.phase === "voting" ? "If voting ended now" : "How the count went"}</h2>
          <p className="mb-4 max-w-[65ch] text-muted">
            Each round counts everyone&apos;s highest pick still in the running. If nothing has more than half,
            last place is knocked out and those ballots move to their next pick.
          </p>
          <RoundsChart result={result} labels={labels} color="var(--purple)" />
          <p className="mt-6">
            <span className="font-bold">{ballots.length} ballot{ballots.length === 1 ? "" : "s"}:</span>{" "}
            {ballots.map((b) => b.name).join(", ")}
          </p>
        </section>
      )}

      {cycle.phase === "nominating" && (
        <section id="nominate" className="scroll-mt-4">
          {!user ? (
            <p>
              <Link href={signIn} className="pixel-btn inline-block bg-yellow text-xl">Sign in to nominate</Link>
            </p>
          ) : mine < NOMINATIONS_PER_PERSON ? (
            <NominateForm
              key={again?.id ?? "new"}
              remaining={NOMINATIONS_PER_PERSON - mine}
              past={history.map(summarize)}
              prefill={prefill}
            />
          ) : (
            <p className="text-muted">
              You&apos;ve used both of your nominations. Withdraw one below to swap it for something else.
            </p>
          )}
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="font-pixel text-2xl">
            {nominations.length === 0 ? "No nominations yet" : `${nominations.length} nomination${nominations.length === 1 ? "" : "s"}`}
          </h2>
          {history.length > 0 && <Link href="/game-of-the-month/nominations" className="underline">Past nominations</Link>}
        </div>
        {nominations.length === 0 ? (
          <p className="text-muted">{cycle.phase === "nominating" ? "Be the first to suggest a game." : "Nothing was nominated this month."}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {nominations.map((n) => (
              <NominationCard
                key={n.id}
                n={n}
                past={findPast(history, n)}
                winner={cycle.phase === "closed" && n.id === winner?.id}
                canWithdraw={cycle.phase === "nominating" && n.userId === user?.id}
                admin={Boolean(user?.isAdmin)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Box art is usually portrait, but some (like many SNES boxes) is landscape. */
function heroSize(cover: Cover) {
  const width = cover.width > cover.height ? 280 : 160;
  return { width, height: Math.round((width * cover.height) / cover.width) };
}

function NominationCard({
  n,
  past,
  winner,
  canWithdraw,
  admin,
}: {
  n: Nomination;
  past?: PastGame;
  winner: boolean;
  canWithdraw: boolean;
  admin: boolean;
}) {
  return (
    <li className={`flex gap-3 border-[3px] border-ink bg-field p-3 ${winner ? "shadow-[6px_6px_0_var(--yellow)]" : ""}`}>
      {n.cover ? (
        <Image src={n.cover.src} alt="" width={64} height={91} unoptimized className="h-[91px] w-16 shrink-0 border-2 border-ink object-cover" />
      ) : (
        <span aria-hidden className="grid h-[91px] w-16 shrink-0 place-items-center border-2 border-ink bg-panel font-pixel text-2xl text-muted">?</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-tight">
          {winner && <span className="mr-1" aria-label="Winner">🏆</span>}
          {n.infoUrl ? <a href={n.infoUrl} target="_blank" rel="noreferrer nofollow ugc" className="hover:underline">{n.title}</a> : n.title}
        </p>
        <p className="text-sm text-purple">{[n.platform, n.year].filter(Boolean).join(", ")}</p>
        <PlayTime beat={n.beat} hltbId={n.hltbId} title={n.title} />
        {n.pitch && <p className="mt-1 text-sm">&ldquo;{n.pitch}&rdquo;</p>}
        <p className="mt-1 text-sm text-muted">
          Nominated by {n.nominator}
          {past && <span className="block">{pastLabel(summarize(past))}</span>}
        </p>
        {(canWithdraw || admin) && (
          <p className="mt-1 flex flex-wrap gap-x-3">
            <RemoveNomination id={n.id} title={n.title} admin={!canWithdraw} />
          </p>
        )}
      </div>
    </li>
  );
}
