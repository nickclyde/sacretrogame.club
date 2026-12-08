import { z } from "zod";
import { GUIDE_MAX_LENGTH } from "@/lib/guide";
import { guideDraftWanted, scriptAuthorized, submitGuideDraft } from "@/lib/guide-draft";

// For a host's own script, which shows GUIDE_DRAFT_TOKEN instead of signing in. There is no
// Origin check because no browser is involved, and no cookie is read.

const refused = () => Response.json({ error: "Not allowed." }, { status: 401, headers: { "Cache-Control": "no-store" } });

/** Which game needs a "how to play" guide written, if any, and when to ask again. */
export async function GET(request: Request) {
  if (!scriptAuthorized(request)) return refused();
  const { job, checkAgainAt } = await guideDraftWanted();
  return Response.json({ job, checkAgainAt }, { headers: { "Cache-Control": "no-store" } });
}

const body = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), text: z.string().trim().min(1).max(GUIDE_MAX_LENGTH) });

/** Hands in a draft for a host to review. It is kept only for the month that wants one. */
export async function POST(request: Request) {
  if (!scriptAuthorized(request)) return refused();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: `Send a month and a guide of up to ${GUIDE_MAX_LENGTH} characters.` }, { status: 400 });
  }
  if (!(await submitGuideDraft(parsed.data.month, parsed.data.text))) {
    return Response.json({ error: "No draft is wanted for that month." }, { status: 409 });
  }
  return Response.json({ ok: true });
}
