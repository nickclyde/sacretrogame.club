"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CATEGORIES, PLACE_NAME_MAX, type Category } from "@/data/places";

const input = "w-full border-[3px] border-ink bg-field px-3 py-2";

type Status = { kind: "idle" | "saving" } | { kind: "saved"; approved: boolean } | { kind: "error"; message: string };

/** A place a host is correcting, as the form starts out. */
export type EditedPlace = { id: string; name: string; category: Category; address: string; url: string | null };

/**
 * Suggests a place for the map, or with `editing`, lets a host correct one. The server finds
 * the address, so there is no pin to drop.
 */
export function PlaceForm({ host, editing, onDone }: { host: boolean; editing?: EditedPlace; onDone?: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(editing?.name ?? "");
  const [category, setCategory] = useState<Category | "">(editing?.category ?? "");
  const [address, setAddress] = useState(editing?.address ?? "");
  const [url, setUrl] = useState(editing?.url ?? "");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const moved = editing && address.trim() !== editing.address;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus({ kind: "saving" });
    const res = await fetch(editing ? `/api/places/${editing.id}` : "/api/places", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, category, address, url }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) return setStatus({ kind: "error", message: data?.error ?? "That didn't work. Try again." });
    router.refresh();
    if (editing) return onDone?.();
    setName("");
    setCategory("");
    setAddress("");
    setUrl("");
    setStatus({ kind: "saved", approved: Boolean(data?.approved) });
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="font-bold">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={PLACE_NAME_MAX} required autoComplete="off" className={input} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-bold">What is it?</span>
        <select value={category} onChange={(e) => setCategory(e.target.value as Category)} required className={`${input} max-w-xs`}>
          <option value="" disabled>Pick one</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-bold">Street address</span>
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          maxLength={200}
          required
          autoComplete="off"
          placeholder="1234 J St, Sacramento"
          className={input}
        />
        <span className="text-xs text-muted">
          {editing
            ? "Change it to move the pin: the new address gets looked up, and saved the way the lookup writes it."
            : "The shop's public address. It is shown on the map, so no home addresses."}
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-bold">Website <span className="font-normal text-muted">(optional)</span></span>
        <input inputMode="url" autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://" className={input} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={status.kind === "saving"} className="pixel-btn bg-yellow text-xl">
          {status.kind === "saving"
            ? editing && !moved ? "Saving" : "Looking it up"
            : editing ? "Save changes" : host ? "Add to the map" : "Suggest it"}
        </button>
        {editing && (
          <button type="button" disabled={status.kind === "saving"} onClick={onDone} className="text-sm underline disabled:opacity-50">
            Cancel
          </button>
        )}
        {status.kind === "saved" && (
          <p role="status" className="text-green">
            {status.approved ? "It's on the map." : "Thanks! A host will take a look before it shows on the map."}
          </p>
        )}
        {status.kind === "error" && <p role="alert" className="text-red">{status.message}</p>}
      </div>
    </form>
  );
}
