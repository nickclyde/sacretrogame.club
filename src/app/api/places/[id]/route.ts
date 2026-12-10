import { after } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { announceMap, placeMessage } from "@/lib/discord";
import { locate, placeInput } from "@/lib/place-input";
import { approvePlace, claimPlacePost, getPlace, removePlace, updatePlace } from "@/lib/places";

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

/**
 * Lets a host correct a place, waiting or on the map. The address is only looked up again if it
 * changed, which is what moves the pin. Nothing is posted to Discord.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/places/[id]">) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user?.isAdmin) return Response.json({ error: "Admins only." }, { status: 403 });
  const { id } = await ctx.params;
  const place = z.uuid().safeParse(id).success ? await getPlace(id) : null;
  if (!place) return Response.json({ error: "That place is gone." }, { status: 404 });
  const parsed = placeInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, { status: 400 });

  const { name, category, address, url } = parsed.data;
  let spot = { address: place.address, lat: place.lat, lng: place.lng };
  if (address !== place.address) {
    const found = await locate(address);
    if ("error" in found) return Response.json({ error: found.error }, { status: found.status });
    spot = found;
  }
  const result = await updatePlace(id, { name, category, url, ...spot });
  if (result === "duplicate") return Response.json({ error: "Another place already has that name and address." }, { status: 409 });
  if (result === "gone") return Response.json({ error: "That place is gone." }, { status: 404 });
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
