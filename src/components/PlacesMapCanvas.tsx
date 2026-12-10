"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Map, Marker, NavigationControl, Popup, type MapRef } from "react-map-gl/maplibre";
import { directionsTo } from "@/data/libraries";
import { categoryOf, type Category } from "@/data/places";
import { siteName } from "@/lib/links";
import type { ShownPlace } from "@/lib/places";
import { currentTheme, subscribeTheme } from "@/lib/theme";
import { DARK_MAP_STYLE, MAP_STYLE, maplibregl } from "./maplibre";

type Props = {
  /** Places still waiting for a host can be in here too. They get a "?" pin. */
  places: ShownPlace[];
  selected: string | null;
  onSelect: (id: string | null) => void;
};

const PIN: Record<Category, string> = {
  store: "bg-yellow",
  arcade: "bg-purple",
  repair: "bg-green",
};

/** Where the map starts: on the selected place, around every pin, or over Sacramento when it is empty. */
function startingView(places: ShownPlace[], selected: ShownPlace | undefined) {
  if (selected) return { longitude: selected.lng, latitude: selected.lat, zoom: 14 };
  if (places.length === 0) return { bounds: [-121.56, 38.43, -121.24, 38.69] as [number, number, number, number], fitBoundsOptions: { padding: 40 } };
  const lngs = places.map((p) => p.lng);
  const lats = places.map((p) => p.lat);
  return {
    bounds: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)] as [number, number, number, number],
    fitBoundsOptions: { padding: 50, maxZoom: 13 },
  };
}

export default function PlacesMapCanvas({ places, selected, onSelect }: Props) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "light");
  const map = useRef<MapRef>(null);
  const open = places.find((p) => p.id === selected);

  // Bring a place picked from the list into view. The first render is covered by startingView.
  const lng = open?.lng;
  const lat = open?.lat;
  useEffect(() => {
    if (lng === undefined || lat === undefined || !map.current) return;
    map.current.flyTo({ center: [lng, lat], zoom: Math.max(map.current.getZoom(), 13) });
  }, [lng, lat]);

  return (
    <div className="themed-map pixel-box h-[420px] overflow-hidden">
      <Map
        ref={map}
        mapLib={maplibregl}
        initialViewState={startingView(places, open)}
        mapStyle={theme === "dark" ? DARK_MAP_STYLE : MAP_STYLE}
        cooperativeGestures
        attributionControl={{ compact: true }}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {places.map((p) => (
          <Marker
            key={p.id}
            longitude={p.lng}
            latitude={p.lat}
            anchor="center"
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              onSelect(p.id);
            }}
          >
            <button
              type="button"
              aria-label={p.approved ? p.name : `${p.name}, waiting for approval`}
              className={`grid h-8 min-w-8 cursor-pointer place-items-center border-[3px] border-ink px-1 text-base leading-none shadow-[3px_3px_0_var(--shadow)] ${
                p.approved ? PIN[p.category] : "border-dashed bg-field font-pixel text-lg text-ink"
              }`}
            >
              <span aria-hidden>{p.approved ? categoryOf(p.category).glyph : "?"}</span>
            </button>
          </Marker>
        ))}
        {open && (
          <Popup longitude={open.lng} latitude={open.lat} offset={20} closeButton={false} onClose={() => onSelect(null)} maxWidth="260px">
            <p className="text-base font-bold leading-snug">{open.name}</p>
            <p className="text-sm text-muted">
              {categoryOf(open.category).label}
              {!open.approved && ", waiting for approval"}
            </p>
            <p className="mt-1 text-sm">{open.address}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a className="underline" href={directionsTo(`${open.name}, ${open.address}`)} target="_blank" rel="noreferrer">Directions</a>
              {open.url && <a className="underline" href={open.url} target="_blank" rel="noreferrer">{siteName(open.url)}</a>}
              {open.approved && (
                <a className="underline" href={`#place-${open.id}`}>
                  {open.tips.length === 0 ? "Tips" : `${open.tips.length} tip${open.tips.length === 1 ? "" : "s"}`}
                </a>
              )}
            </p>
          </Popup>
        )}
      </Map>
    </div>
  );
}
