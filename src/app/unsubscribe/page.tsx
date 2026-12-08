import Link from "next/link";

export const metadata = { title: "Unsubscribe | Sac Retro Game Club", robots: { index: false } };

/** Where the unsubscribe link in club emails lands. It takes a button press, so link scanners can't unsubscribe anyone. */
export default async function Unsubscribe(props: PageProps<"/unsubscribe">) {
  const params = await props.searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  if (params.done) {
    return (
      <div className="max-w-md">
        <h1 className="font-pixel text-4xl leading-tight">You&apos;re unsubscribed</h1>
        <p className="mt-3">
          No more club emails. If you change your mind, turn them back on from{" "}
          <Link href="/account#emails" className="font-bold underline">your account</Link>.
        </p>
      </div>
    );
  }

  if (params.error || !token) {
    return (
      <p>
        This unsubscribe link didn&apos;t work. You can turn off club emails from{" "}
        <Link href="/account#emails" className="font-bold underline">your account</Link> instead.
      </p>
    );
  }

  return (
    <div className="max-w-md">
      <h1 className="font-pixel text-4xl leading-tight">Stop club emails?</h1>
      <p className="mt-3">
        You won&apos;t get meetup reminders or game of the month news by email anymore. Sign-in links still work.
      </p>
      <form method="post" action="/api/unsubscribe" className="mt-6">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="pixel-btn bg-yellow text-xl">Unsubscribe</button>
      </form>
    </div>
  );
}
