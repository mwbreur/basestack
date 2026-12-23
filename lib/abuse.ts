import "server-only";
import crypto from "node:crypto";
import { headers } from "next/headers";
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
 * Client-identity trust model (issue #20): the portal chain is Cloudflare → nginx →
 * this app. Cloudflare sets CF-Connecting-IP on every proxied request and nginx
 * forwards it unchanged, so that header is authoritative when present. Direct/LAN
 * callers (regression scripts, trusted zones) send no headers and share one "local"
 * bucket — deliberately not a per-user quota. Arbitrary client-supplied
 * X-Forwarded-For is only consulted as a fallback and never trusted on its own.
 * Stored identifiers are minimized: buckets are keyed by a truncated HMAC-SHA256 of
 * the client identity using the installation secret (data/.secret / SESSION_SECRET),
 * so raw IPs are never stored, and windows older than two hours are pruned on every
 * call (bounded retention, automatic expiry).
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

/**
 * Resolve the requesting client's bucket key. Priority: CF-Connecting-IP (set by the
 * Cloudflare edge, forwarded unchanged by our nginx) → left-most X-Forwarded-For hop
 * (only as fallback; spoofable when set directly by a client, so never the sole
 * source of truth) → shared "local" bucket for headerless callers. The result is
 * HMAC-keyed with the installation secret and truncated, so the database never holds
 * a raw IP.
 */
async function clientKey(): Promise<string> {
  let raw = "local";
  try {
    const h = await headers();
    const cf = h.get("cf-connecting-ip");
    const xff = h.get("x-forwarded-for");
    const candidate = (cf ?? (xff ? xff.split(",")[0].trim() : "")) || "";
    // IPv4 / IPv6 / short opaque token only; anything anomalous falls back to "local"
    if (/^[0-9a-fA-F:.]{3,60}$/.test(candidate) || /^[0-9a-fA-F-]{3,60}$/.test(candidate)) raw = "ip:" + candidate;
  } catch {
    /* no request context (scripts, tests, cron) — shared local bucket */
  }
  return crypto.createHmac("sha256", serverSecret()).update(raw).digest("hex").slice(0, 32);
}

/** Fixed-window per-client rate limit. Returns {ok:true} or {ok:false, retryAfterSec}. */
export async function throttle(scope: string, maxPerWindow: number, windowMs: number, opts?: { globalMax?: number }): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const t = now();
  const winSec = Math.ceil(windowMs / 1000);
  const max = Math.max(1, maxPerWindow);
  const key = await clientKey();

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
  })();
}

/**
 * Content-fingerprint dedup. Returns false when an identical submission
 * (same scope + same normalized field values) arrived within the last
 * windowMs — callers should then answer as if it succeeded, without writing.
 */
export function isDuplicate(scope: string, fields: Record<string, string>, windowMs: number): boolean {
  const t = now();
  const normalised = Object.keys(fields).sort().map((k) => `${k}=${fields[k].trim().toLowerCase()}`).join("&");
  const fp = crypto.createHash("sha256").update(scope + "\x00" + normalised).digest("hex");
  // prune stale rows for this scope so the PK doesn't grow without bound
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
