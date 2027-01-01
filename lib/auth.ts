import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { redirect } from "next/navigation";
import { db, getUser, logAudit } from "./db";
import { hasPerm, type Area } from "./permissions";

/**
 * Auth: stateless signed-cookie sessions (jose, HS256) + optional WebAuthn passkeys.
 * Secrets live in data/.secret (auto-generated on first run) or SESSION_SECRET env.
 */

const secretPath = path.join(process.cwd(), "data", ".secret");

function loadSecret(): Uint8Array {
  let key = process.env.SESSION_SECRET;
  if (!key) {
    if (fs.existsSync(secretPath)) key = fs.readFileSync(secretPath, "utf8").trim();
    else {
      key = crypto.randomBytes(32).toString("hex");
      fs.mkdirSync(path.dirname(secretPath), { recursive: true });
      fs.writeFileSync(secretPath, key, { mode: 0o600 });
    }
  }
  // Issue #79: fail fast on a weak operator-supplied secret (short value pasted from an
  // example, left at the default) instead of silently signing tokens with half the entropy.
  // The error tells the operator how to fix it and never includes the secret itself.
  const bytes = Buffer.byteLength(key, "utf8");
  if (bytes < 32) throw new Error(
    `SESSION_SECRET/data/.secret is too weak (${bytes} bytes < 32): signing needs >= 256 bits of ` +
    `entropy. Set a strong secret, e.g. SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").`
  );
  return new TextEncoder().encode(key);
}
const secret = /* cache per process */ (globalThis as Record<string, unknown>).__ms_secret ?? loadSecret();

/** Stable per-installation secret for keyed hashing outside the session cookie
 *  (lib/abuse.ts client buckets, issue #20). Same source of truth as sessions. */
export function serverSecret(): string {
  return Buffer.from(secret as Uint8Array).toString("hex");
}

/* ------------------------------------------------------------------ *
 * Issue #10: passkey ceremony challenges live in SQLite, not process
 * memory. A globalThis Map lost every challenge on restart and could
 * never be shared across instances (a verify request can land on a
 * different process than the begin that issued it), and the login map
 * used one constant key ("login"), so concurrent logins overwrote each
 * other. Challenges are now keyed per (ceremony kind, user): SQLite's
 * file-level locking makes consume-once atomic across processes, and
 * every row carries a short expiry. Same-user concurrent ceremonies
 * are last-write-wins by design — one active ceremony per user.
 * ------------------------------------------------------------------ */
const CHALLENGE_TTL_MS = 5 * 60_000; // ceremonies are short-lived by nature
db.exec(`CREATE TABLE IF NOT EXISTS passkey_challenges (
  kind TEXT NOT NULL CHECK(kind IN ('register','login')),
  user_id TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (kind, user_id)
)`);

/** Store a challenge for one user + kind, replacing any previous (expired or not) one. */
function storeChallenge(kind: "register" | "login", userId: string, challenge: string): void {
  const now = Date.now();
  // Opportunistic cleanup so expired rows never pile up; also removes same-key rows.
  db.prepare("DELETE FROM passkey_challenges WHERE expires_at <= ? OR (kind = ? AND user_id = ?)").run(now, kind, userId);
  db.prepare("INSERT INTO passkey_challenges (kind, user_id, challenge, expires_at) VALUES (?, ?, ?, ?)")
    .run(kind, userId, challenge, now + CHALLENGE_TTL_MS);
}

/**
 * Atomically consume a challenge: returns it exactly once, or null when absent/expired.
 * The SELECT+DELETE run in one transaction so two concurrent processes can never both
 * consume the same ceremony (SQLite serializes writers via file locks).
 */
function consumeChallenge(kind: "register" | "login", userId: string): string | null {
  const take = db.transaction(() => {
    const now = Date.now();
    const row = db.prepare("SELECT challenge FROM passkey_challenges WHERE kind = ? AND user_id = ? AND expires_at > ?")
      .get(kind, userId, now) as { challenge: string } | undefined;
    if (row) db.prepare("DELETE FROM passkey_challenges WHERE kind = ? AND user_id = ?").run(kind, userId);
    return row?.challenge ?? null;
  });
  return take.immediate();
}

const COOKIE = "ms_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export async function createSession(username: string, role: string) {
  // Issue #130: stamp the session with the user's current session_version. A later
  // password change bumps that version, which invalidates every cookie issued
  // before it (see currentUser) — other devices are signed out, this one is
  // re-issued a fresh cookie by the change-password action.
  const sv = getUser(username)?.session_version ?? 0;
  const token = await new SignJWT({ sub: username, role, sv })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE / 60}m`)
    .sign(secret as Uint8Array);
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: await cookieSecure(),
    path: "/", maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

/**
 * Whether the session cookie should carry the Secure attribute.
 * Plain-HTTP access (LAN IP, machine hostname, no proxy) must NOT mark it Secure:
 * browsers then store the cookie but never send it back and every admin page
 * bounces to /admin/login. Override with COOKIE_SECURE=true|false.
 */
async function cookieSecure(): Promise<boolean> {
  const forced = process.env.COOKIE_SECURE;
  if (forced !== undefined) return forced === "true";
  try {
    const h = await headers();
    const proto = h.get("x-forwarded-proto"); // set by our reverse proxy when TLS terminates there
    if (proto) return proto === "https";
  } catch { /* not in a request scope */ }
  return false; // direct/local access: keep the cookie sendable over plain HTTP
}

/** Returns the logged-in admin user row, or null. Never throws. */
export async function currentUser(): Promise<{ username: string; role: string } | null> {
  try {
    const store = await cookies();
    const token = store.get(COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, secret as Uint8Array, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    // A valid signed cookie is not sufficient after an account is deleted.
    // Always resolve the live account and role so revocation takes effect now.
    const user = getUser(payload.sub);
    if (!user) return null;
    // Issue #130: a cookie issued before the latest password change carries a stale
    // session version and is rejected, even though its signature and expiry are fine.
    // Cookies minted before this feature have no sv claim and read as version 0,
    // matching the migrated column default, so the upgrade itself logs nobody out.
    const sv = typeof payload.sv === "number" ? payload.sv : 0;
    if (sv !== (user.session_version ?? 0)) return null;
    return { username: user.username, role: user.role };
  } catch { return null; }
}

/** Guard for admin pages & mutations — redirect helper for pages, throws for actions. */
export async function requireAdmin() {
  const u = await currentUser();
  if (!u) throw new Error("UNAUTHORIZED");
  return u;
}

/* ── Issue #30: role-based authorization (deny-by-default) ────────────────
 * The session cookie carries a role claim, but enforcement never trusts it:
 * every guard re-reads the user's role from SQLite on each call, so revoked
 * or changed permissions take effect immediately and deleted accounts lose
 * access at once (a stale cookie for a removed user finds no row ⇒ denied). */

/** Mutation guard: throws UNAUTHORIZED (no session) or FORBIDDEN (role lacks the area). */
export async function requirePerm(area: Area): Promise<{ username: string; role: string }> {
  const u = await currentUser();
  if (!u) throw new Error("UNAUTHORIZED");
  const role = getUser(u.username)?.role; // live DB read — never the JWT claim
  if (!hasPerm(role, area)) throw new Error("FORBIDDEN:" + area);
  return { username: u.username, role: role as string };
}

/** Page guard: same check, but redirects to the dashboard instead of throwing (server components). */
export async function requireAreaPage(area: Area): Promise<{ username: string; role: string }> {
  const u = await currentUser();
  if (!u) redirect("/admin/login");
  const role = getUser(u.username)?.role;
  if (!hasPerm(role, area)) redirect("/admin");
  return { username: u.username, role: role as string };
}

/* ── password login with lockout + rate limit ───────────────────────────── */

const attempts = new Map<string, { n: number; reset: number }>();
// Issue #80: the map is bounded. Without a cap, random-username floods ("user"+rand() per
// request) minted one fresh bucket each and grew the heap without bound. When the cap is
// reached the entry whose window expires soonest is evicted (an O(n) sweep; n <= cap), so
// map size stays <= MAX_KEYS no matter how many distinct keys arrive within one window.
const MAX_TRACKED_KEYS = 4096;

export function rateOk(key: string, limit = 8, windowMs = 15 * 60_000) {
  const now = Date.now();
  if (attempts.size >= MAX_TRACKED_KEYS) pruneExpired(now);
  if (attempts.size >= MAX_TRACKED_KEYS) {
    // still full: drop the entry whose expiry arrives first (bounded work per insert)
    let oldestKey: string | null = null, oldestReset = Infinity;
    for (const [k, a] of attempts) if (a.reset < oldestReset) { oldestReset = a.reset; oldestKey = k; }
    if (oldestKey !== null) attempts.delete(oldestKey);
  }
  const a = attempts.get(key);
  if (!a || a.reset < now) { attempts.set(key, { n: 1, reset: now + windowMs }); return true; }
  if (a.n >= limit) return false;
  a.n++; return true;
}

/** Drop expired keys so the active-map size stays bounded (called before insert). */
function pruneExpired(now: number): void {
  for (const [k, a] of attempts) if (a.reset <= now) attempts.delete(k);
}

export function checkRateLimit(username: string) {
  // Keyed per-account only (issue #4): x-forwarded-for is client-supplied and
  // spoofable behind a proxy, so including it let attackers mint fresh buckets.
  // The meaningful lockout state (failed count, locked_until) already lives in
  // SQLite, so restarts don't reset protection; this in-memory map is only a
  // soft throttle on top of the durable per-account lockout.
  const key = username.toLowerCase();
  if (!rateOk(key)) return "Te veel inlogpogingen — probeer over 15 minuten opnieuw.";
  const u = getUser(username);
  if (u?.locked_until && u.locked_until > Date.now())
    return `Account vergrendeld tot ${new Date(u.locked_until).toLocaleTimeString("nl-NL")}.`;
  return null;
}

export function registerFailure(username: string) {
  const u = getUser(username); if (!u) return;
  const failed = u.failed + 1;
  const lockedUntil = failed >= 5 ? Date.now() + 15 * 60_000 : 0;
  dbUpdateUser(username, { failed, locked_until: lockedUntil });
}
export function clearFailures(username: string) { dbUpdateUser(username, { failed: 0, locked_until: 0 }); }

function dbUpdateUser(username: string, patch: Record<string, unknown>) {
  const sets = Object.keys(patch).map((k) => `${k} = ?`).join(", ");
  db.prepare(`UPDATE users SET ${sets} WHERE username = ?`)
    .run(...Object.values(patch), username);
}

export function verifyPassword(username: string, password: string): boolean {
  const u = getUser(username);
  if (!u) { /* hash a dummy to keep timing constant for unknown users */ crypto.scryptSync(password, "dummiesalt", 64); return false; }
  const hash = crypto.scryptSync(password, u.salt, 64).toString("hex");
  const expected = Buffer.from(u.scrypt_hash, "hex"), actual = Buffer.from(hash, "hex");
  const ok = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!ok) registerFailure(username); else clearFailures(username);
  return ok;
}

/** Minimum length for a password set from inside the admin UI (issue #130). */
export const MIN_PASSWORD_LENGTH = 10;

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; error: "missing" | "rate" | "locked" | "current" | "short" | "same" };

/**
 * Issue #130: change the signed-in user's own password after re-authentication.
 * Fail-closed order: the current password is verified first (counting toward the
 * same durable lockout as login, via verifyPassword), only then is the new
 * password judged. On success the hash/salt rotate, failure counters clear, and
 * session_version bumps so every other session is invalidated; the caller must
 * re-issue the current session (createSession) or this device is signed out too.
 * Passkeys are untouched and keep working. The setpassword CLI remains the
 * forgotten-password recovery path and bumps the version the same way.
 */
export function changePassword(username: string, currentPassword: string, newPassword: string): ChangePasswordResult {
  if (!currentPassword || !newPassword) return { ok: false, error: "missing" };
  const u = getUser(username);
  if (!u) return { ok: false, error: "current" };
  if (u.locked_until && u.locked_until > Date.now()) return { ok: false, error: "locked" };
  // Soft throttle on top of the durable lockout, keyed per account like login (#4).
  if (!rateOk("pwchange:" + username.toLowerCase())) return { ok: false, error: "rate" };
  if (!verifyPassword(username, currentPassword)) return { ok: false, error: "current" };
  if (newPassword.length < MIN_PASSWORD_LENGTH) return { ok: false, error: "short" };
  if (newPassword === currentPassword) return { ok: false, error: "same" };
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(newPassword, salt, 64).toString("hex");
  db.prepare(
    "UPDATE users SET scrypt_hash = ?, salt = ?, failed = 0, locked_until = 0, " +
    "session_version = COALESCE(session_version, 0) + 1 WHERE username = ?",
  ).run(hash, salt, username);
  logAudit(username, "user.password-change", username);
  return { ok: true };
}

/** Role lookup for session creation (never throws). */
export function getUserRoleSafe(username: string): string {
  try { return getUser(username)?.role ?? "admin"; } catch { return "admin"; }
}

/* ── WebAuthn passkeys (@simplewebauthn/server) ──────────────────────────── */

let webauthnMod: typeof import("@simplewebauthn/server") | null = null;
async function wa() {
  if (!webauthnMod) webauthnMod = await import("@simplewebauthn/server");
  return webauthnMod!;
}

export const rpId = () => process.env.WEBAUTHN_RP_ID || "localhost";
export const origin = () => process.env.NEXT_PUBLIC_ORIGIN || "http://localhost:3000";

/** Stored credential ids for excludeCredentials (base64url strings), never throws. */
function storedCredIds(u: { passkey_cred: string | null }): string[] {
  if (!u.passkey_cred) return [];
  try { const j = JSON.parse(u.passkey_cred); return typeof j?.id === "string" ? [j.id] : []; } catch { return []; }
}

/** Start a registration ceremony for the logged-in admin. Returns options to pass to the browser. */
export async function beginPasskeyRegistration(username: string) {
  const { generateRegistrationOptions } = await wa();
  const u = getUser(username); if (!u) throw new Error("UNAUTHORIZED");
  const options = await generateRegistrationOptions({
    rpName: "MotoSchurink", rpID: rpId(), userName: username,
    userDisplayName: username,
    attestationType: "none",
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
    excludeCredentials: storedCredIds(u).map((id) => ({ id })),
  });
  storeChallenge("register", username, options.challenge);
  return options;
}

export async function verifyPasskeyRegistration(username: string, attestation: unknown) {
  const { verifyRegistrationResponse } = await wa();
  const expected = consumeChallenge("register", username); if (!expected) return false;
  try {
    const res = await verifyRegistrationResponse({
      response: attestation as Parameters<typeof verifyRegistrationResponse>[0]["response"],
      expectedChallenge: expected, expectedOrigin: origin(), expectedRPID: rpId(),
      requireUserVerification: false,
    });
    const info = res.verified ? res.registrationInfo : undefined;
    if (!info?.credential) return false;
    const cred = JSON.stringify({
      id: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
      counter: info.credential.counter ?? 0,
    });
    dbUpdateUser(username, { passkey_cred: cred });
    return true;
  } catch { return false; }
}

export async function beginPasskeyLogin(username: string) {
  const { generateAuthenticationOptions } = await wa();
  const u = getUser(username);
  if (!u?.passkey_cred) return null;
  /* v13 types take the base64url credential id directly (no Buffer, no type field) */
  const storedId = JSON.parse(u.passkey_cred).id as string;
  const options = await generateAuthenticationOptions({
    rpID: rpId(), allowCredentials: [{ id: storedId }],
    userVerification: "preferred",
  });
  storeChallenge("login", u?.username ?? username, options.challenge);
  return options;
}

export async function verifyPasskeyLogin(userId: string, assertion: Record<string, unknown>) {
  const { verifyAuthenticationResponse } = await wa();
  const u = getUser(userId); if (!u?.passkey_cred) return null;
  // Challenges are keyed per user (issue #10): the old single "login" key let
  // concurrent logins overwrite each other's challenges.
  const expected = consumeChallenge("login", u.username); if (!expected) return null;
  let cred;
  try {
    const stored = JSON.parse(u.passkey_cred);
    const o = await verifyAuthenticationResponse({
      response: assertion as unknown as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: expected, expectedOrigin: origin(), expectedRPID: rpId(),
      credential: {
        id: stored.id as string,
        publicKey: new Uint8Array(Buffer.from(stored.publicKey as string, "base64url")),
        counter: u.passkey_counter ?? 0,
      },
      requireUserVerification: false,
    });
    if (!o.verified) return null;
    dbUpdateUser(userId, { passkey_counter: o.authenticationInfo.newCounter });
    return true;
  } catch { return null; }
}