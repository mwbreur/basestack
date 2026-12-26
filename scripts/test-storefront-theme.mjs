// Storefront theme opt-in regression — plain .mjs against the runner's live server (suite convention:
// every regression talks HTTP + SQLite directly; lib/storefront-theme.ts is resolved in-process by Next.js).
// Verifies: absent setting → classic, unknown id → strict fallback, showroom opt-in swaps the wrapper,
// locale cookie still applies inside showroom, and restoring brings the marquee back.
import assert from "node:assert/strict";
import path from "node:path";
import Database from "better-sqlite3";

const base = process.env.BASE ? process.env.BASE.replace(/\/$/, "") : null;
if (!base) {
  console.error("storefront-theme test needs BASE — run via scripts/run-regressions.mjs (npm test).");
  process.exit(1);
}

const dbPath = process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db");
const db = new Database(dbPath);
const setRow = db.prepare(
  "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
);
const delRow = db.prepare("DELETE FROM settings WHERE key = ?");

async function home(cookie) {
  const r = await fetch(base + "/", cookie ? { headers: { Cookie: cookie } } : {});
  assert.equal(r.status, 200, "home renders");
  return r.text();
}

try {
  // 1. No setting → classic wrapper (opt-in only).
  delRow.run("storefront_theme");
  let html = await home();
  assert.ok(html.includes('data-storefront-theme="classic"'), "absent setting renders the classic storefront");
  assert.ok(html.includes('marquee-track'), "classic home keeps the sale marquee");

  // 2. Unknown value → strict fallback to classic (never a half-themed page).
  setRow.run("storefront_theme", "invalid");
  html = await home();
  assert.ok(html.includes('data-storefront-theme="classic"'), "unknown theme id falls back to classic");

  // 3. Opt-in: showroom wrapper, hero + contact CTA + bike grid; marquee hidden.
  setRow.run("storefront_theme", "showroom");
  setRow.run("site_city", "Teststad");
  html = await home();
  assert.ok(html.includes('data-storefront-theme="showroom"'), "setting=showroom renders the showroom wrapper");
  assert.ok(html.includes("showroom-hero"), "showroom hero present");
  assert.ok(html.includes("showroom-contact"), "showroom contact CTA present");
  assert.ok(html.includes("showroom-bike-card"), "featured bikes render as showroom cards");
  assert.ok(!html.includes('marquee-track'), "marquee hidden inside the showroom theme");

  // 4. Locale cookie still works inside showroom (structural markers).
  const en = await home("ms_locale=en");
  assert.ok(en.includes('data-storefront-theme="showroom"'), "locale cookie does not break the opt-in");

  // 5. Restored → classic + marquee back.
  delRow.run("storefront_theme");
  delRow.run("site_city");
  html = await home();
  assert.ok(html.includes('data-storefront-theme="classic"'), "restored setting renders classic again");
  assert.ok(html.includes('marquee-track'), "marquee returns after restoring classic");
} finally {
  db.close();
}

console.log("storefront theme: opt-in, fallback, localisation and restore checks passed");