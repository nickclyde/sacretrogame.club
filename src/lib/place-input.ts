import { z } from "zod";
import { CATEGORY_IDS, PLACE_NAME_MAX, inArea } from "@/data/places";
import { geocode } from "./google";
import { linkField } from "./link-field";

/** What gets typed for a place. A member's suggestion and a host's edit take the same fields. */
export const placeInput = z.object({
  name: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(2, "Enter the place's name.").max(PLACE_NAME_MAX, `Keep the name to ${PLACE_NAME_MAX} characters or fewer.`)),
  category: z.enum(CATEGORY_IDS, "Pick what kind of place it is."),
  address: z.string().trim().min(5, "Enter the place's street address.").max(200, "That address is too long."),
  url: linkField("Enter a web address, like https://example.com"),
});

export type Located = { address: string; lat: number; lng: number };

/**
 * Finds a typed street address and keeps it the way the geocoder writes it. Unlike the address
 * a voter typed for drive times, this is a shop's public address, and it is stored and shown on
 * the map. Answers with an error to send back when it can't be used.
 */
export async function locate(address: string): Promise<Located | { error: string; status: number }> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return { error: "Looking up addresses is not set up yet.", status: 503 };
  let found;
  try {
    found = await geocode(address, key);
  } catch {
    return { error: "Couldn't look up that address. Try again in a minute.", status: 502 };
  }
  if (!found) return { error: "Couldn't find that address. Try adding the city or ZIP.", status: 404 };
  if (!inArea(found)) return { error: "That's outside the Sacramento area.", status: 400 };
  return { address: found.formatted.replace(/, USA$/, ""), lat: found.lat, lng: found.lng };
}
