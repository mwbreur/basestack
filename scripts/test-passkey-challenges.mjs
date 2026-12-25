#!/usr/bin/env node
/**
 * Regression check for issue #10 — passkey ceremony challenges in SQLite.
 *
 * Usage (from the repo root, with the app running):
 *   npm run build && PORT=3001 setsid nohup npm start &
 *   node scripts/test-passkey-challenges.mjs            # BASE defaults to the live sub-path deploy
 *
 * The old implementation kept challenges in process memory (globalThis Maps keyed by a
 * constant "login" key): every restart wiped them, and concurrent logins overwrote each
 * other. Challenges now live in SQLite keyed per (ceremony kind, user) with a short TTL,
 * consumed atomically (SELECT+DELETE in one transaction) so a challenge can never be
 * replayed or double-used — and they survive process restarts because the store is the
 * database file, not the heap.
 *
 * The script drives the real server actions over HTTP exactly like the browser does
 * (Next's own compiled flight client encodes the arguments), so it exercises the full
 * wire path: action dispatch -> SQLite challenge store -> consume-once semantics.
 * It is self-restoring: throwaway users and their challenge rows are removed at the end.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3001/unsloth/basestack";
const MARK = "PKREG-" + Math.random().toString(36).slice(2, 8).toUpperCase(); // per-run marker
// Actions lower-case the username before looking the user up — seed lowercase names.
const USER_A = (MARK + "-a").toLowerCase();
const USER_B = (MARK + "-b").toLowerCase();

const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db")));
const challengeRows = (u) => db.prepare("SELECT kind, user_id, expires_at FROM passkey_challenges WHERE user_id = ?").all(u);

// ---- 0. sanity: the action ids must be discoverable from the current build
const chunkFiles = [];
{
  // Next 16 / Turbopack: the login page's server actions compile into
  // .next/server/chunks/ssr/<mangled>_actions_mjs_<hash>.js (route "/" → "_" on disk).
  const ssrDir = path.join(".next", "server", "chunks", "ssr");
  try {
    for (const f of fs.readdirSync(ssrDir))
      if (f.includes("app_admin_(auth)_login_page_actions") && f.endsWith(".js")) chunkFiles.push(path.join(ssrDir, f));
  } catch { /* dir missing — fall through to the webpack-era layout */ }
  if (!chunkFiles.length) {
    // webpack-era layout (Next ≤15): compiled client chunks per route
    const dir = path.join(".next", "static", "chunks", "app", "admin", "(auth)", "login");
    if (fs.existsSync(dir))
      for (const f of fs.readdirSync(dir)) if (/^page-.*\.js$/.test(f)) chunkFiles.push(path.join(dir, f));
  }
}
if (!chunkFiles.length) { console.error("FAIL: no login page chunk found — run `npm run build` first"); process.exit(1); }

// ---- 1. seed two throwaway users that own a passkey credential (clone an existing row shape)
const template = db.prepare("SELECT * FROM users WHERE username = 'eigenaar'").get();
if (!template) { console.error("FAIL: seed user 'eigenaar' missing — run scripts/seed.mjs"); process.exit(1); }
const cred = JSON.stringify({ id: Buffer.from(MARK).toString("base64url"), publicKey: "cHJvYmUta2V5", counter: 0 });
for (const u of [USER_A, USER_B]) {
  db.prepare("DELETE FROM users WHERE username = ?").run(u); // idempotent re-runs
  db.prepare("DELETE FROM passkey_challenges WHERE user_id = ?").run(u);
  const cols = Object.keys(template).filter((c) => c !== "id");
  const vals = cols.map((c) => (c === "username" ? u : c === "passkey_cred" ? cred : template[c]));
  db.prepare(`INSERT INTO users (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...vals);
}

// ---- 2. collect candidate server-action ids from the compiled login page chunk
const candidates = new Set();
for (const f of chunkFiles) {
  const src = fs.readFileSync(f, "utf8");
  // Action ids in current builds are NOT fixed-length (e.g. 42 hex chars) — match a range, not {40}.
  for (const m of src.matchAll(/[a-f0-9]{32,64}/g)) candidates.add(m[0]);
}
if (!candidates.size) { console.error("FAIL: no action ids in the login chunk — stale build?"); process.exit(1); }

// ---- 3. encode args exactly like the browser (Next's compiled flight client)
const flight = await import("next/dist/compiled/react-server-dom-turbopack/client.node.js");
async function callAction(id, args) {
  const body = await flight.encodeReply(args, { temporaryReferences: new Map() });
  const r = await fetch(`${BASE}/admin/login`, {
    method: "POST",
    headers: { "Next-Action": id, "Content-Type": "text/plain" },
    body: body instanceof FormData ? body : String(body),
  });
  return { status: r.status, text: (await r.text()) };
}

// ---- 4. identify the two passkey actions by behaviour, not by position in the bundle
let optionsId = null, loginId = null;
for (const id of candidates) {
  const { status, text } = await callAction(id, [USER_A]);
  if (status !== 200) continue;
  if (text.includes('"challenge"')) { optionsId = id; continue; }
  if (/1:"error"/.test(text)) loginId = id; // passkeyLogin rejects a one-arg call with "error"
}
if (!optionsId) { console.error("FAIL: could not identify the passkey-options action among ids:", [...candidates].join(",")); process.exit(1); }
if (!loginId)  { console.error("FAIL: could not identify the passkey-login action; found options at", optionsId.slice(0, 8)); process.exit(1); }

let failures = 0;
function check(name, cond, extra = "") {
  console.log((cond ? "PASS" : "FAIL") + "  " + name + (extra ? "  (" + extra + ")" : ""));
  if (!cond) failures++;
}

try {
  // A. issuing options writes a challenge row keyed per user, with an expiry in the future
  const a1 = await callAction(optionsId, [USER_A]);
  check("A1 passkeyOptions(A) responds 200", a1.status === 200, `status ${a1.status}`);
  check("A2 challenge row written for A", challengeRows(USER_A).length === 1);
  const rowA = challengeRows(USER_A)[0];
  check("A3 row is keyed kind=login for that user", rowA?.kind === "login" && rowA?.user_id === USER_A);
  check("A4 expiry is in the future (TTL enforced)", Number(rowA?.expires_at) > Date.now());

  // B. per-user keying: a second user's ceremony does not clobber the first (old bug: one constant "login" key)
  const b1 = await callAction(optionsId, [USER_B]);
  check("B1 passkeyOptions(B) responds 200", b1.status === 200);
  check("B2 both users hold concurrent challenges", challengeRows(USER_A).length === 1 && challengeRows(USER_B).length === 1);

  // C. same-user repeat issues exactly one live challenge (last-write-wins, no duplicate rows)
  await callAction(optionsId, [USER_A]);
  check("C1 repeated options for A still yields exactly one row", challengeRows(USER_A).length === 1);

  // D. consume-once: a malformed login attempt consumes A's challenge (DELETE inside the verify transaction)
  const bad = await callAction(loginId, [USER_A, "x", "{}"]); // garbage id + empty credential JSON
  check("D1 passkeyLogin(A) rejects the malformed attempt", bad.status === 200 && /"error"/.test(bad.text));
  check("D2 the challenge was consumed (single-use)", challengeRows(USER_A).length === 0);

  // E. a second consume attempt is harmless (no replay, no crash)
  const again = await callAction(loginId, [USER_A, "x", "{}"]);
  check("E1 replayed attempt is rejected cleanly", again.status === 200 && /"error"/.test(again.text));
  check("E2 no challenge row re-appears for A", challengeRows(USER_A).length === 0);

  // F. the other user's challenge was untouched by A's consumption (key isolation)
  check("F1 B's challenge survives A's consume", challengeRows(USER_B).length === 1);
} finally {
  // self-restoring: remove the throwaway users and any rows they own
  db.prepare("DELETE FROM passkey_challenges WHERE user_id IN (?, ?)").run(USER_A, USER_B);
  db.prepare("DELETE FROM users WHERE username IN (?, ?)").run(USER_A, USER_B);
  db.close();
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
