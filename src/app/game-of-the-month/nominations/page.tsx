import Image from "next/image";
import Link from "next/link";
import { PlayTime } from "@/components/PlayTime";
import { NOMINATIONS_PER_PERSON } from "@/data/gotm";
import { getUser } from "@/lib/auth/session";
import { pickForMonth } from "@/lib/game-picks";
import { playWindow, previousKey, voteDay } from "@/lib/gotm";
import { syncCycle } from "@/lib/gotm-announce";
import { currentCycle, listNominations, listPastNominations } from "@/lib/gotm-db";
import { findPast, nominateAgainPath, timesText, type PastGame } from "@/lib/nomination-history";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Past nominations | Sac Retro Game Club",
  description: "Every game nominated for the Sac Retro Game Club's game of the month, and how many times.",
};

export default async function PastNominations() {
  const [user, cycle] = await Promise.all([getUser(), currentCycle()]);
  // Make sure the last vote's winner is recorded, in case this is the first page anyone opens after it.
  await Promise.all([syncCycle(cycle), pickForMonth(previousKey(cycle.key))]);
  const [history, current] = await Promise.all([listPastNominations(cycle.key), listNominations(cycle.key)]);

  const upNow = new Set(current.map((n) => findPast(history, n)?.id));
  const mine = user ? current.filter((n) => n.userId === user.id).length : 0;
  const canNominate = cycle.phase === "nominating" && mine < NOMINATIONS_PER_PERSON;
  const waiting = history.filter((g) => !g.wonCycle);
  const picked = history.filter((g) => g.wonCycle);

  const againHref = (g: PastGame) => {
    if (!canNominate || g.wonCycle) return null;
    const path = nominateAgainPath(g.id);
    return user ? path : `/sign-in?next=${encodeURIComponent(path)}`;
  };
  const list = (games: PastGame[]) => (
    <ul className="grid gap-4 sm:grid-cols-2">
      {games.map((g) => (
        <PastCard key={g.id} game={g} upNow={upNow.has(g.id)} againHref={againHref(g)} />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-12">
      <section>
        <p className="text-muted">
          <Link href="/game-of-the-month" className="underline">Game of the month</Link>
        </p>
        <h1 className="mt-1 font-pixel text-4xl leading-tight sm:text-5xl">Past nominations</h1>
        <p className="mt-3 max-w-[60ch]">
          Every game that has been up for a vote, and how many times. Plenty of good ones didn&apos;t win, so if you
          see something you&apos;d still like to play, nominate it again.
        </p>
      </section>

      {history.length === 0 && (
        <p className="text-muted">Nothing here yet. Nominations show up once their vote is over.</p>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="mb-3 font-pixel text-2xl">Still waiting for a turn</h2>
          {list(waiting)}
        </section>
      )}

      {picked.length > 0 && (
        <section>
          <h2 className="mb-3 font-pixel text-2xl">Picked by the club</h2>
          {list(picked)}
        </section>
      )}
    </div>
  );
}

function PastCard({ game: g, upNow, againHref }: { game: PastGame; upNow: boolean; againHref: string | null }) {
  return (
    <li className="flex gap-3 border-[3px] border-ink bg-field p-3">
      {g.cover ? (
        <Image src={g.cover.src} alt="" width={64} height={91} unoptimized className="h-[91px] w-16 shrink-0 border-2 border-ink object-cover" />
      ) : (
        <span aria-hidden className="grid h-[91px] w-16 shrink-0 place-items-center border-2 border-ink bg-panel font-pixel text-2xl text-muted">?</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-tight">
          {g.infoUrl ? <a href={g.infoUrl} target="_blank" rel="noreferrer nofollow ugc" className="hover:underline">{g.title}</a> : g.title}
        </p>
        <p className="text-sm text-purple">{[...g.platforms, g.year].filter(Boolean).join(", ")}</p>
        <PlayTime beat={g.beat} hltbId={g.hltbId} title={g.title} />
        {g.wonCycle && <p className="mt-1 text-sm">🏆 Game of the month, {playWindow(g.wonCycle)}</p>}
        <p className="mt-1 text-sm font-bold">Nominated {timesText(g.votes.length)}</p>
        <ul className="text-sm text-muted">
          {g.votes.map((v) => (
            <li key={v.cycle}>{voteDay(v.cycle)}, by {v.nominators.join(" and ")}</li>
          ))}
        </ul>
        {upNow ? (
          <p className="mt-1 text-sm">On this month&apos;s list</p>
        ) : (
          againHref && (
            <p className="mt-1 text-sm">
              <Link href={againHref} className="underline" aria-label={`Nominate ${g.title} again`}>Nominate again</Link>
            </p>
          )
        )}
      </div>
    </li>
  );
}
