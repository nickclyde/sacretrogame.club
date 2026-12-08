import { sameOrigin, seeOther } from "@/lib/auth/http";
import { getUser } from "@/lib/auth/session";
import { setSubscribed } from "@/lib/subscribers";

/** Turns club emails on or off for the signed-in member. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const user = await getUser();
  if (!user) return seeOther(request, "/sign-in?next=/account");
  const on = (await request.formData()).get("action") === "on";
  const done = await setSubscribed(user.id, on);
  return seeOther(request, `/account?emails=${!done ? "no-address" : on ? "on" : "off"}#emails`);
}
