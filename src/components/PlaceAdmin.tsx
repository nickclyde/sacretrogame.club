"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ACTIONS = {
  approve: { method: "PATCH", label: "Approve (host)", confirm: (name: string) => `Put ${name} on the map?` },
  remove: { method: "DELETE", label: "Remove place (host)", confirm: (name: string) => `Take ${name} and its tips off the map?` },
  withdraw: { method: "DELETE", label: "Withdraw", confirm: (name: string) => `Withdraw your suggestion of ${name}?` },
} as const;

/** Approves, removes, or withdraws a place. Only rendered for those who may. The API checks again. */
export function PlaceAction({ id, name, action }: { id: string; name: string; action: keyof typeof ACTIONS }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { method, label, confirm: question } = ACTIONS[action];

  async function run() {
    if (!confirm(question(name))) return;
    setBusy(true);
    const res = await fetch(`/api/places/${id}`, { method }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "That didn't work. Try again.");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={run} disabled={busy} className="text-sm underline disabled:opacity-50">{label}</button>
      {error && <span role="alert" className="text-sm text-red">{error}</span>}
    </>
  );
}

/** Only rendered for hosts. The API checks again. */
export function RemoveTip({ placeId, userId, name }: { placeId: string; userId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`Remove ${name}'s tip?`)) return;
    setBusy(true);
    const res = await fetch(`/api/places/${placeId}/tip`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "Couldn't remove it. Try again.");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={remove} disabled={busy} className="text-sm underline disabled:opacity-50">
        Remove tip (host)
      </button>
      {error && <span role="alert" className="text-sm text-red">{error}</span>}
    </>
  );
}
