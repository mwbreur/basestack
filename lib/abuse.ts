import "server-only";
import crypto from "node:crypto";
import { currentAddress } from "./client-address.mjs";
import { db } from "./db";
import { serverSecret } from "./auth";

/**
 * Shared abuse-control layer for the public (unauthenticated) forms — issue #9,
 * hardened per issue #20.
 *
 * Three primitives, all backed by the shared SQLite database so state survives
 * process restarts and is shared by every app instance pointed at the same file:
 *
 *  1. throttle(scope, maxPerWindow, windowMs) — fixed-window rate limit PER CLIENT.
 *     Every visitor gets their own quota bucket (see clientKey()), so one visitor
 *     or bot cannot exhaust the allowance of everyone else. The decision and the
 *     counter increment run inside a single SQLite transaction, so concurrent
 *     submissions cannot race past the cap. Callers may pass opts.globalMax to keep
 *     an extra per-form circuit breaker for exceptional load — it is a safety net,
 *     not the normal quota path.
 *  2. isDuplicate(scope, fields) — content fingerprint of a submission. An identical
 *     submission inside the dedup window is treated as a retry: the caller gets the
 *     same success result WITHOUT writing a second record (idempotent duplicate
 *     handling).
 *  3. honeypot(formData) — hidden "website" field; bots fill it, humans never see
 *     it. Filled → silently report success without writing anything (privacy-conscious:
 *     no IP logging, no fingerprinting, no cookies).
 *
 * server.mjs validates the socket peer before accepting a proxy address.
 * Only keyed digests are retained. Expired windows are pruned on traffic.
 */

const now = () => Math.floor(Date.now() / 1000);

/* Migration (issue #20): form_throttle used to be keyed by scope alone — one shared
   counter per form, so a single visitor could exhaust the whole allowance. It is now
   (scope, client_key). Throttle state is transient, so a legacy-shaped table is
   rebuilt rather than migrated. */
{
  const cols = new Set((db.prepare("PRAGMA table_info(form_throttle)").all() as { name: string }[]).map((c) => c.name));
  if (cols.size > 0 && !cols.has("client_key")) db.exec("DROP TABLE form_throttle");
}
db.exec(`CREATE TABLE IF NOT EXISTS form_throttle (
  scope TEXT NOT NULL,
  client_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (scope, client_key)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS form_fingerprints (
  scope TEXT NOT NULL,
  fp TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (scope, fp)
)`);

function clientKey(): string {
  // Development and scripts without a server context share a conservative fallback.
  const address = currentAddress();
  const raw = address ? "ip:" + address : "local";
  return crypto.createHmac("sha256", serverSecret()).update(raw).digest("hex").slice(0, 32);
}

/** Fixed-window per-client rate limit. Returns {ok:true} or {ok:false, retryAfterSec}. */
export async function throttle(scope: string, maxPerWindow: number, windowMs: number, opts?: { globalMax?: number }): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const t = now();
  const winSec = Math.ceil(windowMs / 1000);
  const max = Math.max(1, maxPerWindow);
  const key = clientKey();

  // Atomic decision + increment: one transaction per call, so concurrent requests
  // cannot both observe a stale counter and over-admit (issue #20 acceptance).
  return db.transaction((): { ok: true } | { ok: false; retryAfterSec: number } => {
    // Bounded retention: purge windows that have already expired so the table
    // cannot grow without bound and stale identifiers disappear automatically.
    db.prepare("DELETE FROM form_throttle WHERE window_start < ?").run(t - Math.max(winSec * 4, 3600));

    const bump = (bucketKey: string, cap: number): { ok: true } | { ok: false; retryAfterSec: number } => {
      const row = db.prepare("SELECT window_start, count FROM form_throttle WHERE scope = ? AND client_key = ?").get(scope, bucketKey) as { window_start: number; count: number } | undefined;
      if (!row || t - row.window_start >= winSec) {
        // first hit in a (new) window for this key — start its counter at 1
        db.prepare("INSERT INTO form_throttle (scope, client_key, window_start, count) VALUES (?, ?, ?, 1) ON CONFLICT(scope, client_key) DO UPDATE SET window_start=excluded.window_start, count=1").run(scope, bucketKey, t);
        return { ok: true };
      }
      if (row.count >= cap) {
        const retryAfterSec = Math.max(1, Math.ceil(row.window_start + winSec - t));
        return { ok: false, retryAfterSec }; // strictly still in the window — do NOT reset
      }
      // under the cap — atomically count this hit (increment in the same tx as the read)
      db.prepare("UPDATE form_throttle SET count = count + 1 WHERE scope = ? AND client_key = ?").run(scope, bucketKey);
      return { ok: true };
    };

    const own = bump(key, max);
    if (!own.ok) return own;
    // Optional broader circuit breaker (per-form ceiling above the per-client quota).
    if (opts?.globalMax !== undefined) {
      const global = bump("__global__|" + scope, opts.globalMax);
      if (!global.ok) return global;
    }
    return { ok: true };
  }).immediate();
}

/**
 * Content-fingerprint dedup. Returns false when an identical submission
 * (same scope + same normalized field values) arrived within the last
 * windowMs — callers should then answer as if it succeeded, without writing.
 *
 * Issue #64 hardening: the fingerprint is a keyed, domain-separated HMAC-SHA-256
 * under the installation secret (an exposed database alone no longer lets an
 * attacker confirm guesses of low-entropy fields such emails/names), the field
 * set is canonicalised as stable JSON over sorted key/value pairs (no delimiter
 * ambiguity), and the prune + insert runs as ONE immediate transaction with an
 * insert-on-conflict changes() check, so two processes submitting identical
 * content cannot race past the primary key.
 */
export function isDuplicate(scope: string, fields: Record<string, string>, windowMs: number): boolean {
  const t = now();
  // Canonicalisation: stable JSON over sorted key/value pairs is unambiguous — the old
 // delimiter-joined format could let field values containing the delimiter collide.
  const canonical = JSON.stringify(
    Object.fromEntries(
      Object.entries(fields)
        .map(([k, v]) => [k, String(v).trim().toLowerCase()] as const)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  );
  // Domain separation: a versioned purpose prefix keeps this digest distinct from the
  // per-client quota key derived from the same secret (other scopes in this module).
  const fp = crypto
    .createHmac("sha256", serverSecret())
    .update("form-fingerprint:v1\x00" + scope + "\x00" + canonical)
    .digest("hex");
  // Atomic: prune stale rows, then INSERT OR IGNORE inside ONE immediate transaction.
  // changes()===0 means the row already existed within the window → duplicate. The
  // insert-on-conflict form also removes the check-then-insert race between processes.
  const inserted = db.transaction(() => {
    db.prepare("DELETE FROM form_fingerprints WHERE scope = ? AND created_at < ?").run(scope, t - Math.ceil(windowMs / 1000) - 1);
    return db.prepare("INSERT OR IGNORE INTO form_fingerprints (scope, fp, created_at) VALUES (?, ?, ?)").run(scope, fp, t).changes;
  }).immediate();
  return inserted === 0;
}

/** Honeypot check: silently true when a human-shaped bot filled the hidden field. */
export function isHoneypot(formData: FormData): boolean {
  const v = String(formData.get("website") ?? "").trim();
  return v.length > 0;
}
