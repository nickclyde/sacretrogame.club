"use client";

import { useRef, useState } from "react";
import { directionsTo } from "@/data/libraries";
import { CATEGORIES, type Category } from "@/data/places";
import { siteName } from "@/lib/links";
import type { ShownPlace } from "@/lib/places";
import { PlaceAction, PlaceEdit, RemoveTip } from "./PlaceAdmin";
import { PlacesMap } from "./PlacesMap";
import { TipForm } from "./TipForm";

type Props = {
  places: ShownPlace[];
  /** Suggestions waiting for a host: all of them for a host, a member's own otherwise. */
  pending: ShownPlace[];
  viewer: { canTip: boolean; isAdmin: boolean };
  /** A place to open the map on, from a shared link. */
  openId: string | null;
};

/** The map with its filter and the list under it, which share the selected place. */
export function PlacesExplorer({ places, pending, viewer, openId }: Props) {
  const [filter, setFilter] = useState<Category | null>(null);
  const [selected, setSelected] = useState(() => (places.some((p) => p.id === openId) ? openId : null));
  const mapBox = useRef<HTMLDivElement>(null);

  const shown = filter ? places.filter((p) => p.category === filter) : places;
  // Hosts check where a suggestion landed before approving it.
  const pins = viewer.isAdmin ? [...shown, ...pending] : shown;

  function pick(next: Category | null) {
    setFilter(next);
    const open = places.find((p) => p.id === selected);
    if (next && open && open.category !== next) setSelected(null);
  }

  function showOnMap(id: string) {
    setSelected(id);
    mapBox.current?.scrollIntoView({ block: "center" });
  }

  const chip = (on: boolean) => `pixel-btn px-2.5 py-1 text-base sm:px-3 sm:py-1.5 sm:text-lg ${on ? "bg-yellow" : "bg-field"}`;

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div role="group" aria-label="Show on the map" className="mb-5 flex flex-wrap gap-3">
          <button type="button" aria-pressed={filter === null} onClick={() => pick(null)} className={chip(filter === null)}>
            All ({places.length})
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => pick(c.id)} className={chip(filter === c.id)}>
              <span aria-hidden>{c.glyph}</span> {c.plural} ({places.filter((p) => p.category === c.id).length})
            </button>
          ))}
        </div>
        <div ref={mapBox}>
          <PlacesMap places={pins} selected={selected} onSelect={setSelected} />
        </div>
      </section>

      {pending.length > 0 && (
        <section>
          <h2 className="mb-1 font-pixel text-2xl">{viewer.isAdmin ? `Waiting for approval (${pending.length})` : "Your suggestions"}</h2>
          <p className="mb-3 max-w-[60ch] text-sm text-muted">
            {viewer.isAdmin
              ? "Only hosts see these. Check that the pin landed in the right spot, then approve it or remove it."
              : "A host will take a look before these show on the map."}
          </p>
          <ul className="flex flex-col gap-2">
            {pending.map((p) => (
              <li key={p.id} className="border-[3px] border-dashed border-ink bg-field px-3 py-2">
                <p>
                  <span className="font-bold">{p.name}</span>{" "}
                  <span className="text-sm text-muted">
                    {CATEGORIES.find((c) => c.id === p.category)?.label}
                    {p.suggestedBy && !p.mine && `, suggested by ${p.suggestedBy}`}
                  </span>
                </p>
                <p className="text-sm">{p.address}</p>
                {/* A div, since a host's edit form opens in this row. */}
                <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  {p.url && <a className="underline" href={p.url} target="_blank" rel="noreferrer">{siteName(p.url)}</a>}
                  {viewer.isAdmin ? (
                    <>
                      <button type="button" className="underline" onClick={() => showOnMap(p.id)}>Show on map</button>
                      <PlaceAction id={p.id} name={p.name} action="approve" />
                      <PlaceAction id={p.id} name={p.name} action="remove" />
                      <PlaceEdit place={p} />
                    </>
                  ) : (
                    <PlaceAction id={p.id} name={p.name} action="withdraw" />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {places.length === 0 ? (
        <p className="text-muted">Nothing is on the map yet. Be the first to suggest a place.</p>
      ) : (
        CATEGORIES.filter((c) => !filter || c.id === filter).map((c) => {
          const group = places.filter((p) => p.category === c.id);
          if (group.length === 0) return null;
          return (
            <section key={c.id}>
              <h2 className="mb-3 font-pixel text-2xl">
                <span aria-hidden>{c.glyph}</span> {c.plural}
              </h2>
              <ul className="flex flex-col gap-4">
                {group.map((p) => (
                  <li key={p.id} id={`place-${p.id}`} className="scroll-mt-4 border-[3px] border-ink bg-field p-4">
                    <h3 className="font-pixel text-xl leading-tight">{p.name}</h3>
                    <p>{p.address}</p>
                    <p className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                      <button type="button" className="underline" onClick={() => showOnMap(p.id)}>Show on map</button>
                      <a className="underline" href={directionsTo(`${p.name}, ${p.address}`)} target="_blank" rel="noreferrer">Directions</a>
                      {p.url && <a className="underline" href={p.url} target="_blank" rel="noreferrer">{siteName(p.url)}</a>}
                      {p.suggestedBy && <span className="text-muted">Suggested by {p.suggestedBy}</span>}
                    </p>
                    {p.tips.length > 0 && (
                      <ul className="mt-3 flex flex-col gap-2">
                        {p.tips.map((t, i) => (
                          <li key={i} className="flex flex-wrap items-baseline gap-x-3 border-l-[3px] border-purple pl-3">
                            <span className="min-w-0 break-words">
                              {t.name && <span className="font-bold">{t.name}: </span>}
                              {t.body}
                            </span>
                            {t.userId && <RemoveTip placeId={p.id} userId={t.userId} name={t.name ?? "this member"} />}
                          </li>
                        ))}
                      </ul>
                    )}
                    {(viewer.canTip || viewer.isAdmin) && (
                      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                        {/* Keyed by the saved tip, so the box starts from it after a save or a host's removal. */}
                        {viewer.canTip && <TipForm key={p.myTip ?? ""} placeId={p.id} tip={p.myTip} />}
                        {viewer.isAdmin && <PlaceAction id={p.id} name={p.name} action="remove" />}
                        {viewer.isAdmin && <PlaceEdit place={p} />}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
