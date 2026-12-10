import { after } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { announceMap, placeMessage } from "@/lib/discord";
import { approvePlace, claimPlacePost, getPlace, removePlace } from "@/lib/places";

/** Lets a host put a member's suggestion on the map. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/places/[id]">) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user?.isAdmin) return Response.json({ error: "Admins only." }, { status: 403 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await approvePlace(id))) return Response.json({ error: "That suggestion was already approved or removed." }, { status: 404 });
  if (await claimPlacePost(id)) {
    after(async () => {
      const place = await getPlace(id);
      if (place) await announceMap(placeMessage(place));
    });
  }
  return Response.json({ ok: true });
}

/** Withdraws your own suggestion while it waits for a host, or removes any place as a host. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/places/[id]">) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await removePlace(id, user))) return Response.json({ error: "That place can't be removed now." }, { status: 403 });
  return Response.json({ ok: true });
}
