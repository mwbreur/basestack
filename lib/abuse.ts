import "server-only";
import crypto from "node:crypto";
import { db } from "./db";

/**
 * Shared abuse-control layer for the public (unauthenticated) forms — issue #9.
 *
 * Three primitives, all backed by the shared SQLite database so state survives
 * process restarts and is shared by every app instance pointed at the same file:
 *
 *  1. throttle(scope, maxPerWindow, windowMs) — fixed-window per-form rate limit.
 *     Exceeding it returns a clear retry-after response; no record is written.
 *  2. dedupeFingerprint(scope, fields) — content fingerprint of a submission.
 *     An identical submission inside the dedup window is treated as a retry:
 *     the caller gets the same success result WITHOUT writing a second record
 *     (idempotent duplicate handling).
 *  3. honeypot(formData) — hidden "website" field; bots fill it, humans never see
 *     it. Filled → silently report success without writing anything (privacy-conscious:
 *     no IP logging, no fingerprinting, no cookies).
 *
 * Single-instance note: the SQLite file is per-host; instances sharing the data
 * directory share throttle state. Forwarded-IP headers are NOT trusted (issue #4
 * removed spoofable keys) — limits are per-form, not per-IP.
 */

db.exec(`CREATE TABLE IF NOT EXISTS form_throttle (
  scope TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS form_fingerprints (
  scope TEXT NOT NULL,
  fp TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (scope, fp)
)`);

const now = () => Math.floor(Date.now() / 1000);

/** Fixed-window rate limit. Returns {ok:true} or {ok:false, retryAfterSec}. */
export function throttle(scope: string, maxPerWindow: number, windowMs: number): { ok: true } | { ok: false; retryAfterSec: number } {
  const t = now();
  const row = db.prepare("SELECT window_start, count FROM form_throttle WHERE scope = ?").get(scope) as { window_start: number; count: number } | undefined;
  if (!row || t - row.window_start >= Math.ceil(windowMs / 1000)) {
    // first hit in (new) window — resets the counter
    db.prepare("INSERT INTO form_throttle (scope, window_start, count) VALUES (?, ?, 1) ON CONFLICT(scope) DO UPDATE SET window_start=excluded.window_start, count=1").run(scope, t);
    return { ok: true };
  }
  if (row.count >= maxPerWindow) {
    const retryAfterSec = Math.max(1, Math.ceil((row.window_start + Math.ceil(windowMs / 1000) - t)));
    return { ok: false, retryAfterSec };
  }
  db.prepare("UPDATE form_throttle SET count = count + 1 WHERE scope = ?").run(scope);
  return { ok: true };
}

/**
 * Content-fingerprint dedofup. Returns false when an identical submission
 * (same scope + same normalized field values) arrived within the last
 * windowMs — callers should then answer as if it succeeded, without writing.
 */
export function isDuplicate(scope: string, fields: Record<string, string>, windowMs: number): boolean {
  const t = now();
  const normalised = Object.keys(fields).sort().map((k) => `${k}=${fields[k].trim().toLowerCase()}`).join("&");
  const fp = crypto.createHash("sha256").update(scope + "\x00" + normalised).digest("hex");
  // prune stale rows for this scope so thePK doesn't grow without bound
  db.prepare("DELETE FROM form_fingerprints WHERE scope = ? AND created_at < ?").run(scope, t - Math.ceil(windowMs / 1000) - 1);
  const existing = db.prepare("SELECT 1 FROM form_fingerprints WHERE scope = ? AND fp = ?").get(scope, fp);
  if (existing) return true;
  db.prepare("INSERT INTO form_fingerprints (scope, fp, created_at) VALUES (?, ?, ?)").run(scope, fp, t);
  return false;
}

/** Honeypot check: silently true when a human-shaped bot filled the hidden field. */
export function isHoneypot(formData: FormData): boolean {
  const v = String(formData.get("website") ?? "").trim();
  return v.length > 0;
}
