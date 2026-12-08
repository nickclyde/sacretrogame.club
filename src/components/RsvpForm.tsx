"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ANSWERS, BRINGING_MAX, type Answer } from "@/data/rsvp";

type Props = { month: string; answer: Answer | null; bringing: string | null };

/** The signed-in member's RSVP for the upcoming meetup: an answer, and what they're bringing. */
export function RsvpForm({ month, answer, bringing }: Props) {
  const router = useRouter();
  const [text, setText] = useState(bringing ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function send(next: Answer | null, note: string) {
    setBusy(true);
    setSaved(false);
    const res = await fetch("/api/rsvp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, answer: next, bringing: note }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "That didn't work. Try again.");
    setError(null);
    // Saying no, or clearing, drops the note on the server too.
    if (next === null || next === "no") setText("");
    setSaved(next !== null);
    router.refresh();
  }

  const coming = answer === "going" || answer === "maybe";

  return (
    <div>
      <div role="group" aria-label="Are you coming?" className="flex flex-wrap gap-3">
        {ANSWERS.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={answer === a.id}
            disabled={busy}
            onClick={() => send(a.id, text)}
            className={`pixel-btn text-lg ${answer === a.id ? "bg-yellow" : "bg-field"}`}
          >
            {a.label}
          </button>
        ))}
      </div>

      {coming && (
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            send(answer, text);
          }}
        >
          <label htmlFor="bringing" className="font-bold">What are you bringing? (optional)</label>
          <p className="mb-2 max-w-[60ch] text-sm text-muted">
            A console, games, controllers, a CRT? Members will see it next to your name, while visitors see it without
            your name. Discord will also be notified.
          </p>
          <div className="flex flex-wrap gap-3">
            <input
              id="bringing"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSaved(false);
              }}
              maxLength={BRINGING_MAX}
              placeholder="A CRT and a Saturn"
              autoComplete="off"
              className="min-w-0 flex-1 basis-56 border-[3px] border-ink bg-field px-3 py-2"
            />
            <button type="submit" disabled={busy} className="pixel-btn bg-field">Save</button>
          </div>
        </form>
      )}

      <p className="mt-3 flex min-h-6 flex-wrap gap-x-4 text-sm">
        {saved && !error && <span role="status" className="text-green">Saved.</span>}
        {error && <span role="alert" className="text-red">{error}</span>}
        {answer && (
          <button type="button" disabled={busy} onClick={() => send(null, "")} className="underline disabled:opacity-50">
            Clear my RSVP
          </button>
        )}
      </p>
    </div>
  );
}
