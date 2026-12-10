"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { TIP_MAX } from "@/data/places";

/** The signed-in member's tip for one place: closed until they ask for it, so the list stays short. */
export function TipForm({ placeId, tip }: { placeId: string; tip: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(tip ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(next: string | null) {
    setBusy(true);
    const res = await fetch(`/api/places/${placeId}/tip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tip: next }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "That didn't work. Try again.");
    setError(null);
    if (next === null) setText("");
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold underline">
        {tip ? "Edit my tip" : "Leave a tip"}
      </button>
    );
  }

  const field = `tip-${placeId}`;
  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        send(text);
      }}
    >
      <label htmlFor={field} className="font-bold">Your tip</label>
      <p className="mb-2 max-w-[60ch] text-sm text-muted">
        What should someone know before they go? Members will see it with your name, while visitors see it without
        your name. Discord will also hear about your first tip here.
      </p>
      <textarea
        id={field}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={TIP_MAX}
        rows={3}
        required
        placeholder="Trade-in credit is better than cash, and the import shelf is in the back."
        className="w-full border-[3px] border-ink bg-field px-3 py-2"
      />
      <p className="text-right text-xs text-muted">{text.length}/{TIP_MAX}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={busy || !text.trim()} className="pixel-btn bg-yellow">Save tip</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="text-sm underline disabled:opacity-50">Cancel</button>
        {tip && (
          <button type="button" disabled={busy} onClick={() => send(null)} className="text-sm underline disabled:opacity-50">
            Remove my tip
          </button>
        )}
        {error && <span role="alert" className="text-sm text-red">{error}</span>}
      </p>
    </form>
  );
}
