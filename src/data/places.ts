// The Sacramento retro map. Members suggest places, a host approves them, and members leave tips.

/** In the order the map's filter and list show them. */
export const CATEGORIES = [
  { id: "store", label: "Game store", plural: "Game stores", glyph: "🎮" },
  { id: "arcade", label: "Arcade", plural: "Arcades", glyph: "🕹️" },
  { id: "repair", label: "Repairs and mods", plural: "Repairs and mods", glyph: "🔧" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [Category, ...Category[]];

export function categoryOf(id: string) {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}

/** The longest place name and the longest tip. */
export const PLACE_NAME_MAX = 80;
export const TIP_MAX = 280;

/** How many suggestions one member can have waiting for a host at a time. */
export const PENDING_MAX = 3;

/** Places have to be inside this box around Sacramento: Davis to Placerville, Galt to Lincoln. */
export const AREA = { south: 38.2, north: 39.0, west: -121.9, east: -120.9 };

export function inArea(p: { lat: number; lng: number }) {
  return p.lat >= AREA.south && p.lat <= AREA.north && p.lng >= AREA.west && p.lng <= AREA.east;
}
