import { after } from "next/server";
import { z } from "zod";
import { CATEGORY_IDS, PENDING_MAX, PLACE_NAME_MAX, inArea } from "@/data/places";
import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { announceMap, placeMessage } from "@/lib/discord";
import { geocode } from "@/lib/google";
import { linkField } from "@/lib/link-field";
import { addPlace, claimPlacePost, listPending } from "@/lib/places";
import { rateLimiter } from "@/lib/rate-limit";

const body = z.object({
  name: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(2, "Enter the place's name.").max(PLACE_NAME_MAX, `Keep the name to ${PLACE_NAME_MAX} characters or fewer.`)),
  category: z.enum(CATEGORY_IDS, "Pick what kind of place it is."),
  address: z.string().trim().min(5, "Enter the place's street address.").max(200, "That address is too long."),
  url: linkField("Enter a web address, like https://example.com"),
});

// Each suggestion costs a geocoding lookup. Per-instance limiter, keyed by member; the hard
// ceiling is the daily quota cap on the API key. Hosts are let through to fill the map.
const allowed = rateLimiter(5, 60 * 60 * 1000);

/** Suggests a place for the retro map. A host's own go straight on; a member's wait for a host. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to suggest a place." }, { status: 401 });
  if (!user.displayName) return Response.json({ error: "Pick a display name on your account page first." }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, { status: 400 });

  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return Response.json({ error: "Adding places is not set up yet." }, { status: 503 });
  const waiting = `You have ${PENDING_MAX} suggestions waiting for a host. Give them a chance to catch up.`;
  if (!user.isAdmin) {
    // Checked before the lookup so a full queue doesn't spend one. addPlace checks again.
    if ((await listPending(user.id)).length >= PENDING_MAX) return Response.json({ error: waiting }, { status: 409 });
    if (!allowed(user.id)) return Response.json({ error: "That's a lot of suggestions. Try again in an hour." }, { status: 429 });
  }

  // Unlike the address a voter typed for drive times, this is a shop's public address, and it
  // is stored and shown on the map.
  const { name, category, address, url } = parsed.data;
  let found;
  try {
    found = await geocode(address, key);
  } catch {
    return Response.json({ error: "Couldn't look up that address. Try again in a minute." }, { status: 502 });
  }
  if (!found) return Response.json({ error: "Couldn't find that address. Try adding the city or ZIP." }, { status: 404 });
  if (!inArea(found)) return Response.json({ error: "That's outside the Sacramento area." }, { status: 400 });

  const result = await addPlace(
    user.id,
    { name, category, address: found.formatted.replace(/, USA$/, ""), lat: found.lat, lng: found.lng, url },
    user.isAdmin,
  );
  if ("error" in result) {
    const error =
      result.error === "limit"
        ? waiting
        : result.approved
          ? "That place is already on the map."
          : "Someone already suggested that place. It's waiting for a host.";
    return Response.json({ error }, { status: 409 });
  }
  const { place } = result;
  if (place.approved && (await claimPlacePost(place.id))) after(() => announceMap(placeMessage(place)));
  return Response.json({ approved: place.approved });
}
