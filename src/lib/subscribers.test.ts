import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInWith } from "./auth/users";
import { resetDevDb, sql } from "./db";
import { claimRecipients, emailSubscribers, getEmailSettings, setSubscribed, unsubscribe } from "./subscribers";

async function user(name: string, email: string | null) {
  const r = await signInWith({ provider: "discord", subject: name, email, displayName: name }, null);
  if (!("userId" in r)) throw new Error("sign-in failed");
  return r.userId;
}

const token = async (id: string) =>
  (await sql<{ unsubscribe_token: string }>`select unsubscribe_token from users where id = ${id}`)[0].unsubscribe_token;

const mail = { subject: "Hi", paragraphs: ["Hello"], links: [] };

beforeEach(() => resetDevDb());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("club email settings", () => {
  it("are off until a member turns them on", async () => {
    const ana = await user("Ana", "ana@example.com");
    expect(await getEmailSettings(ana)).toEqual({ email: "ana@example.com", subscribed: false });
    expect(await setSubscribed(ana, true)).toBe(true);
    expect(await getEmailSettings(ana)).toEqual({ email: "ana@example.com", subscribed: true });
    await setSubscribed(ana, false);
    expect((await getEmailSettings(ana)).subscribed).toBe(false);
  });

  it("need an email address", async () => {
    const bo = await user("Bo", null);
    expect(await setSubscribed(bo, true)).toBe(false);
    expect(await getEmailSettings(bo)).toEqual({ email: null, subscribed: false });
  });

  it("turn off from the unsubscribe link, which stays the same if they come back", async () => {
    const ana = await user("Ana", "ana@example.com");
    await setSubscribed(ana, true);
    const link = await token(ana);
    expect(await unsubscribe("nope")).toBe(false);
    expect(await unsubscribe(link)).toBe(true);
    expect((await getEmailSettings(ana)).subscribed).toBe(false);
    await setSubscribed(ana, true);
    expect(await token(ana)).toBe(link);
  });
});

describe("claimRecipients", () => {
  it("gives each subscriber an announcement once", async () => {
    const ana = await user("Ana", "ana@example.com");
    await user("Bo", "bo@example.com");
    await setSubscribed(ana, true);
    expect(await claimRecipients("voting:2027-01")).toEqual([{ email: "ana@example.com", unsubscribe_token: await token(ana) }]);
    expect(await claimRecipients("voting:2027-01")).toEqual([]);
    expect(await claimRecipients("winner:2027-01:x")).toHaveLength(1);
  });

  it("catches members who subscribe later, and skips those who left", async () => {
    const ana = await user("Ana", "ana@example.com");
    const bo = await user("Bo", "bo@example.com");
    await setSubscribed(ana, true);
    await claimRecipients("reminder:2026-12");
    await setSubscribed(bo, true);
    await setSubscribed(ana, false);
    expect((await claimRecipients("reminder:2026-12")).map((r) => r.email)).toEqual(["bo@example.com"]);
    expect(await claimRecipients("reminder:2027-01")).toHaveLength(1);
  });
});

describe("the daily cap", () => {
  it("holds members back once a day's allowance is used, longest-standing members first", async () => {
    for (const name of ["Ana", "Bo", "Cy"]) await setSubscribed(await user(name, `${name.toLowerCase()}@example.com`), true);
    const emails = async (announcement: string, perDay: number) => (await claimRecipients(announcement, perDay)).map((r) => r.email);

    expect(await emails("voting:2027-01", 4)).toEqual(["ana@example.com", "bo@example.com", "cy@example.com"]);
    // One left for today, so the winner reaches one member now and the rest on a later call.
    expect(await emails("winner:2027-01:x", 4)).toEqual(["ana@example.com"]);
    expect(await emails("winner:2027-01:x", 4)).toEqual([]);

    // The allowance starts over at midnight UTC.
    await sql`update announcement_emails set created_at = created_at - interval '1 day' where announcement like '%:2027-01%'`;
    expect(await emails("winner:2027-01:x", 4)).toEqual(["bo@example.com", "cy@example.com"]);
  });
});

describe("emailSubscribers", () => {
  it("sends each member their own unsubscribe link, and never twice", async () => {
    const ana = await user("Ana", "ana@example.com");
    await setSubscribed(ana, true);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await emailSubscribers("voting:2027-01", () => mail);
    await emailSubscribers("voting:2027-01", () => mail);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails/batch");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^[\w-]{20,}$/);
    const [sent] = JSON.parse(init.body as string);
    const link = await token(ana);
    expect(sent).toMatchObject({ from: "Sac Retro Game Club <admin@sacretrogame.club>", to: "ana@example.com", subject: "Hi" });
    expect(sent.text).toContain(`https://sacretrogame.club/unsubscribe?token=${link}`);
    expect(sent.headers).toEqual({
      "List-Unsubscribe": `<https://sacretrogame.club/api/unsubscribe?token=${link}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("doesn't build the mail when nobody is waiting for it, and never throws", async () => {
    const build = vi.fn(() => mail);
    await emailSubscribers("voting:2027-01", build);
    expect(build).not.toHaveBeenCalled();

    const ana = await user("Ana", "ana@example.com");
    await setSubscribed(ana, true);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 400 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(emailSubscribers("voting:2027-01", build)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
