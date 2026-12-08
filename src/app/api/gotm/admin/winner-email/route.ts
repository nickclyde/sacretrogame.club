import { sameOrigin } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { renderMail, siteUrl } from "@/lib/club-mail";
import { storedWinner } from "@/lib/gotm-db";
import { GUIDE_MAX_LENGTH } from "@/lib/guide";
import { buildWinnerMail } from "@/lib/mail-schedule";

/**
 * Shows a host the winner email as members would get it, with the "how to play" guide they are
 * still writing. Nothing is saved or sent.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user?.isAdmin) return Response.json({ error: "Admins only." }, { status: 403 });
  const form = await request.formData();
  const month = String(form.get("month") ?? "");
  const guide = String(form.get("text") ?? "").slice(0, GUIDE_MAX_LENGTH);
  const { winner } = await storedWinner(month);
  if (!winner) return Response.json({ error: "That month has no vote winner." }, { status: 404 });

  const mail = await buildWinnerMail(month, winner, guide.trim() || null);
  // The unsubscribe link in a real email carries the member's own token.
  const { html } = renderMail(mail, siteUrl("/unsubscribe"));
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
