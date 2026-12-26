/**
 * Newsletter unsubscribe tokens (owner request 2026-12-26).
 *
 * A subscriber has no account, so the unsubscribe link in a sent newsletter carries
 * a signed token: HMAC-SHA256(email, serverSecret()). Same secret source of truth as
 * session cookies and abuse buckets (lib/auth.ts serverSecret), so rotating SESSION_SECRET
 * invalidates old links — acceptable for mail-borne one-shot links.
 *
 * The link is stateless GET-confirm + POST-delete on /uitschrijven: no account, no cookie,
 * nothing enumerable (the token only verifies for the exact email it was issued for).
 */
import crypto from "node:crypto";
import { serverSecret } from "./auth";
import { absPath } from "./absPath";

/** Normalise exactly like signup: trim + lowercase, so case drift cannot break links. */
export function normalizeNewsletterEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function unsubscribeToken(email: string): string {
  return crypto.createHmac("sha256", serverSecret()).update(normalizeNewsletterEmail(email)).digest("base64url");
}

/** Constant-time compare; wrong length or mismatch ⇒ false. */
export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = unsubscribeToken(email);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(token ?? ""));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Full public URL for the confirm page, BASE_PATH-aware via absPath. */
export function unsubscribeUrl(email: string): string {
  const e = normalizeNewsletterEmail(email);
  return absPath(`/uitschrijven?e=${encodeURIComponent(e)}&t=${unsubscribeToken(e)}`);
}