import { z } from "zod";
import { webUrl } from "./links";

/**
 * An optional link typed by a member. Accepts an address without the scheme, and comes out as
 * a plain http(s) URL or null. `hint` is the message shown when it isn't a web address.
 */
export function linkField(hint: string) {
  return z
    .string()
    .trim()
    .max(500, "That link is too long")
    .transform((s, ctx) => {
      if (!s) return null;
      const href = webUrl(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
      if (!href) ctx.addIssue({ code: "custom", message: hint });
      return href;
    })
    .nullable()
    .default(null);
}
