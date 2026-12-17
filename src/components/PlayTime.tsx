import type { BeatTime } from "@/lib/gotm";
import { beatLine, hltbUrl } from "@/lib/play-time";

/** How long a game takes, and a link to more detail. Shows nothing if neither is known. */
export function PlayTime({ beat, hltbId, title }: { beat: BeatTime | null; hltbId: number | null; title: string }) {
  if (!beat && !hltbId) return null;
  return (
    <p className="text-sm text-muted">
      {beat && <span className="block">{beatLine(beat)}</span>}
      {hltbId && (
        <a href={hltbUrl(hltbId)} target="_blank" rel="noreferrer" className="underline" aria-label={`${title} on HowLongToBeat`}>
          HowLongToBeat
        </a>
      )}
    </p>
  );
}
