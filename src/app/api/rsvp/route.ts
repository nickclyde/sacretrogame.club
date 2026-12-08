import { after } from "next/server";
import { z } from "zod";
import { MEETINGS } from "@/data/meeting";
import { BRINGING_MAX } from "@/data/rsvp";
import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { announceMeetup, bringingMessage } from "@/lib/discord";
import { monthKey } from "@/lib/gotm";
import { nextMeeting } from "@/lib/meeting";
import { claimBringingPost, clearRsvp, listRsvps, removeBringing, rsvpSummary, saveRsvp } from "@/lib/rsvp";

const body = z.object({
  month: z.string(),
  /** Null takes the answer back. */
  answer: z.enum(["going", "maybe", "no"]).nullable(),
  bringing: z.string().trim().max(BRINGING_MAX, `Keep it to ${BRINGING_MAX} characters or fewer.`).nullable().default(null),
});

/** Saves, changes, or clears the signed-in member's RSVP for the upcoming meetup. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to RSVP." }, { status: 401 });
  if (!user.displayName) return Response.json({ error: "Pick a display name on your account page first." }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    // Only the note has a message worth showing. The form can't send anything else wrong.
    const issue = parsed.error.issues.find((i) => i.path[0] === "bringing");
    return Response.json({ error: issue?.message ?? "Bad request" }, { status: 400 });
  }

  // Only the upcoming meetup takes RSVPs. A page left open past a meetup still names the old one.
  const meeting = nextMeeting(MEETINGS);
  const month = monthKey(meeting.start);
  if (parsed.data.month !== month) {
    return Response.json({ error: "That meetup is over. Reload the page to RSVP for the next one." }, { status: 409 });
  }

  const { answer, bringing } = parsed.data;
  if (answer === null) {
    await clearRsvp(month, user.id);
    return Response.json({ ok: true });
  }
  await saveRsvp(month, user.id, answer, bringing);
  const note = await claimBringingPost(month, user.id);
  if (note) {
    after(async () => announceMeetup(bringingMessage(meeting.start, user.displayName, note, rsvpSummary(await listRsvps(month)).going)));
  }
  return Response.json({ ok: true });
}

const removal = z.object({ month: z.string(), userId: z.uuid() });

/** Lets a host take down a member's "what I'm bringing" note. */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user?.isAdmin) return Response.json({ error: "Admins only." }, { status: 403 });
  const parsed = removal.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  if (!(await removeBringing(parsed.data.month, parsed.data.userId))) {
    return Response.json({ error: "That note is already gone." }, { status: 404 });
  }
  return Response.json({ ok: true });
}
