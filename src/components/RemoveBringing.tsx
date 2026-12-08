"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Only rendered for hosts. The API checks again. */
export function RemoveBringing({ month, userId, name }: { month: string; userId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`Remove what ${name} said they're bringing?`)) return;
    setBusy(true);
    const res = await fetch("/api/rsvp", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, userId }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "Couldn't remove it. Try again.");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={remove} disabled={busy} className="text-sm underline disabled:opacity-50">
        Remove note (host)
      </button>
      {error && <span role="alert" className="text-sm text-red">{error}</span>}
    </>
  );
}
