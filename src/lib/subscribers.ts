import { ANNOUNCEMENTS_PER_DAY } from "@/data/emails";
import { randomToken } from "./auth/tokens";
import { renderMail, siteUrl, type Mail } from "./club-mail";
import { sql } from "./db";

export type EmailSettings = {
  /** The verified address announcements go to, if the account has one. */
  email: string | null;
  subscribed: boolean;
};

export async function getEmailSettings(userId: string): Promise<EmailSettings> {
  const [row] = await sql<{ email: string | null; email_announcements: boolean }>`
    select email, email_announcements from users where id = ${userId}`;
  return { email: row?.email ?? null, subscribed: Boolean(row?.email && row.email_announcements) };
}

/** Turns club emails on or off. Turning them on needs a verified address, and returns false without one. */
export async function setSubscribed(userId: string, on: boolean): Promise<boolean> {
  if (!on) {
    await sql`update users set email_announcements = false where id = ${userId}`;
    return true;
  }
  const rows = await sql`
    update users set email_announcements = true, unsubscribe_token = coalesce(unsubscribe_token, ${randomToken()})
    where id = ${userId} and email is not null
    returning id`;
  return rows.length > 0;
}

/** Turns club emails off for whoever holds an unsubscribe link. False if the link is unknown. */
export async function unsubscribe(token: string): Promise<boolean> {
  const rows = await sql`update users set email_announcements = false where unsubscribe_token = ${token} returning id`;
  return rows.length > 0;
}

type Recipient = { email: string; unsubscribe_token: string };

/**
 * Picks who still needs an announcement and records them as sent, in one statement, so each
 * member gets it once however many requests try. An email that then fails to send is not
 * retried: a missed announcement is better than a repeated one.
 *
 * No more than `perDay` announcement emails are claimed in one UTC day, which is how Resend
 * counts its daily allowance. Members past that, longest-standing first, stay unclaimed so a
 * later call can pick them up.
 */
export async function claimRecipients(announcement: string, perDay = ANNOUNCEMENTS_PER_DAY): Promise<Recipient[]> {
  return sql<Recipient>`
    with claimed as (
      insert into announcement_emails (announcement, user_id)
      select ${announcement}, u.id from users u
      where u.email_announcements and u.email is not null and u.unsubscribe_token is not null
        and not exists (select 1 from announcement_emails a where a.announcement = ${announcement} and a.user_id = u.id)
      order by u.created_at, u.id
      limit greatest(0, ${perDay}::int - (select count(*) from announcement_emails where created_at >= date_trunc('day', now(), 'UTC')))
      on conflict do nothing
      returning user_id
    )
    select u.email, u.unsubscribe_token from users u join claimed c on c.user_id = u.id`;
}

const BATCH = 100; // The most Resend takes in one call.

async function sendBatch(key: string, emails: unknown[]) {
  const idempotencyKey = randomToken(16);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      // The same key on a retry stops Resend from sending the batch twice.
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(emails),
    });
    if (res.ok) return;
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    throw new Error(`Resend returned ${res.status}`);
  }
}

/**
 * Emails an announcement to every subscriber who hasn't had it yet. `announcement` names the
 * occasion, such as "voting:2027-01". The mail is only built if someone needs it. Never throws:
 * a page or a vote must not fail over email. Without an API key in dev, the email is logged.
 */
export async function emailSubscribers(announcement: string, build: () => Mail | Promise<Mail>) {
  try {
    const recipients = await claimRecipients(announcement);
    if (!recipients.length) return;
    const mail = await build();
    const render = (r: Recipient) => renderMail(mail, siteUrl(`/unsubscribe?token=${r.unsubscribe_token}`));

    const key = process.env.RESEND_API_KEY;
    if (!key) {
      if (process.env.NODE_ENV === "production") return console.error(`No RESEND_API_KEY, so "${announcement}" was not emailed`);
      console.log(`[dev] Email "${mail.subject}" to ${recipients.map((r) => r.email).join(", ")}:\n${render(recipients[0]).text}`);
      return;
    }
    for (let i = 0; i < recipients.length; i += BATCH) {
      const emails = recipients.slice(i, i + BATCH).map((r) => ({
        from: process.env.EMAIL_ANNOUNCE_FROM || "Sac Retro Game Club <admin@sacretrogame.club>",
        to: r.email,
        ...render(r),
        // Lets mail apps show their own unsubscribe button (RFC 8058), which posts to this address.
        headers: {
          "List-Unsubscribe": `<${siteUrl(`/api/unsubscribe?token=${r.unsubscribe_token}`)}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }));
      await sendBatch(key, emails);
    }
    console.log(`Emailed "${announcement}" to ${recipients.length} members`);
  } catch (e) {
    console.error(`Emailing "${announcement}" failed`, e);
  }
}

/** How many members have been sent the announcements whose names start with `prefix`. */
export async function countSent(prefix: string): Promise<number> {
  const [row] = await sql<{ n: number }>`
    select count(distinct user_id)::int as n from announcement_emails where starts_with(announcement, ${prefix})`;
  return row?.n ?? 0;
}
