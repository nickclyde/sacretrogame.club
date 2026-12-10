import { after } from "next/server";
import { z } from "zod";
import { TIP_MAX } from "@/data/places";
import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { announceMap, tipMessage } from "@/lib/discord";
import { claimTipPost, cleanTip, clearTip, getPlace, saveTip } from "@/lib/places";

/** Null, or nothing but spaces, takes the tip back. */
const body = z.object({ tip: z.string().trim().max(TIP_MAX, `Keep it to ${TIP_MAX} characters or fewer.`).nullable() });

/** Saves, changes, or clears the signed-in member's tip for a place. */
export async function POST(request: Request, ctx: RouteContext<"/api/places/[id]/tip">) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to leave a tip." }, { status: 401 });
  if (!user.displayName) return Response.json({ error: "Pick a display name on your account page first." }, { status: 400 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Not found" }, { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, { status: 400 });

  const tip = cleanTip(parsed.data.tip);
  if (!tip) {
    await clearTip(id, user.id);
    return Response.json({ ok: true });
  }
  if (!(await saveTip(id, user.id, tip))) return Response.json({ error: "That place isn't on the map." }, { status: 404 });
  const first = await claimTipPost(id, user.id);
  if (first) {
    after(async () => {
      const place = await getPlace(id);
      if (place) await announceMap(tipMessage(place, user.displayName, first));
    });
  }
  return Response.json({ ok: true });
}

const removal = z.object({ userId: z.uuid() });

/** Lets a host take down a member's tip. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/places/[id]/tip">) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user?.isAdmin) return Response.json({ error: "Admins only." }, { status: 403 });
  const { id } = await ctx.params;
  const parsed = removal.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(id).success) return Response.json({ error: "Bad request" }, { status: 400 });
  if (!(await clearTip(id, parsed.data.userId))) return Response.json({ error: "That tip is already gone." }, { status: 404 });
  return Response.json({ ok: true });
}
