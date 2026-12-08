"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GUIDE_MAX_LENGTH } from "@/lib/guide";

/**
 * Host control for the "how to play" guide that goes out with a month's winner email. Preview
 * posts the draft to a new tab without saving it. The API checks again.
 */
export function HowToPlayForm({ month, label, stored, status }: { month: string; label: string; stored: string; status: string }) {
  const router = useRouter();
  const [text, setText] = useState(stored);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const id = `how-to-play-${month}`;

  async function save() {
    setBusy(true);
    const res = await fetch("/api/gotm/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "how-to-play", month, text }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setMessage({ text: data?.error ?? "That didn't work.", error: true });
    setMessage({ text: text.trim() ? "Saved." : "Cleared." });
    router.refresh();
  }

  return (
    <form method="post" action="/api/gotm/admin/winner-email" target="_blank">
      <input type="hidden" name="month" value={month} />
      <label htmlFor={id} className="font-bold">{label}</label>
      <p className="text-sm text-muted">{status}</p>
      <textarea
        id={id}
        name="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        maxLength={GUIDE_MAX_LENGTH}
        placeholder={"**Original hardware**\n- **SNES** (1995): the game as it shipped.\n\n**Emulation**\n- Snes9x: <https://www.snes9x.com>"}
        className="mt-2 w-full border-[3px] border-ink bg-field px-3 py-2 font-mono text-sm"
      />
      <div className="mt-2 flex flex-wrap gap-3">
        <button type="button" onClick={save} disabled={busy} className="pixel-btn bg-field">Save</button>
        <button type="submit" className="pixel-btn bg-field">Preview the email</button>
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`mt-2 text-sm ${message.error ? "text-red" : ""}`}>{message.text}</p>}
    </form>
  );
}
