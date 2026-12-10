"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DESCRIPTION_MAX } from "@/data/gotm";

/** Host control for the short description on the homepage's game of the month card. The API checks again. */
export function GameDescriptionForm({ month, title, stored }: { month: string; title: string; stored: string }) {
  const router = useRouter();
  const [text, setText] = useState(stored);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const id = `game-description-${month}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/gotm/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "description", month, text }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setMessage({ text: data?.error ?? "That didn't work.", error: true });
    setMessage({ text: text.trim() ? "Saved. It's on the homepage now." : "Cleared." });
    router.refresh();
  }

  return (
    <form onSubmit={save}>
      <label htmlFor={id} className="font-bold">About {title}</label>
      <p className="text-sm text-muted">
        A sentence or two about the game, shown on the homepage card. Plain text. Leave it empty to show none.
      </p>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={DESCRIPTION_MAX}
        className="mt-2 w-full border-[3px] border-ink bg-field px-3 py-2"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="pixel-btn bg-field">Save</button>
        <span className="text-sm text-muted">{text.length}/{DESCRIPTION_MAX}</span>
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`mt-2 text-sm ${message.error ? "text-red" : ""}`}>{message.text}</p>}
    </form>
  );
}
