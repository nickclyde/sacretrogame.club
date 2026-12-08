import { seeOther } from "@/lib/auth/http";
import { unsubscribe } from "@/lib/subscribers";

/**
 * Turns club emails off for the holder of an unsubscribe link. Mail apps post here on their own
 * for one-click unsubscribe (RFC 8058), so there is no session and no Origin check: the token in
 * the link is the proof. The button on /unsubscribe posts here too.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = new URL(request.url).searchParams.get("token") || form?.get("token")?.toString() || "";
  const known = token ? await unsubscribe(token) : false;
  if (form?.get("List-Unsubscribe") === "One-Click") {
    return new Response(known ? "Unsubscribed" : "Unknown link", { status: known ? 200 : 404 });
  }
  return seeOther(request, known ? "/unsubscribe?done=1" : "/unsubscribe?error=1");
}
