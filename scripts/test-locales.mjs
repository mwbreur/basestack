// Issue #40/#42: public-site language (cookie persistence, switching, html lang,
// content fallback) on a disposable installation. Unit level via locales-assert.mjs
// child process; HTTP level via a spawned server — same pattern as test-adminlang.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-locales-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let server;
let db;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  fs.copyFileSync(path.join(root, "scripts/locales-assert.mjs"), path.join(cwd, "scripts/locales-assert.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // ── unit level ────────────────────────────────────────────────────────────
  const unit = execFileSync(process.execPath, [path.join(root, "scripts/locales-assert.mjs"), root], { cwd, env, encoding: "utf8" });
  assert.match(unit, /ALL GOOD/, unit);

  // ── seed bilingual fixtures directly (same insert pattern as test-adminlang) ──
  const Database = (await import("better-sqlite3")).default;
  db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  const nid = Number(db.prepare("INSERT INTO nieuws (title, body) VALUES (?, ?)")
    .run("Plaats nieuwe motor in Enschede", "Onze winkel heeft een nieuwe motor binnen.").lastInsertRowid);
  const bike = db.prepare("SELECT id, slug FROM bikes ORDER BY id LIMIT 1").get();

  // ── HTTP level ────────────────────────────────────────────────────────────
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "inherit" });
  let ready = false;
  for (let i = 0; i < 200 && !ready; i++) {
    await delay(150);
    try { ready = (await fetch(base + "/")).status < 500; } catch {}
  }
  assert.ok(ready, "server did not start");

  const get = (p, cookie) => fetch(base + p, { headers: cookie ? { cookie } : {} });

  // 1. default visitor sees the Dutch site
  const nlHome = await (await get("/")).text();
  assert.ok(nlHome.includes("Navigatie"), "default homepage must render Dutch chrome");
  assert.ok(!nlHome.includes(">Navigation<"), "Dutch page must not contain EN nav label");

  // 2. an explicit cookie switches the whole shell to English (nav, footer, html lang)
  const enHome = await (await get("/", "ms_locale=en")).text();
  assert.ok(enHome.includes("Navigation"), "en visitor must see English chrome");
  assert.ok(!enHome.includes("Navigatie"), "en page must not contain the Dutch nav label");
  assert.match(enHome, /<html lang="en"/, "html lang attribute must follow the visitor locale");
  const nlHome2 = await (await get("/", "ms_locale=nl")).text();
  assert.ok(nlHome2.includes("Navigatie"), "explicit nl cookie must switch back");

  // 3. garbage / unknown cookie values fall back to Dutch, never blank or crash
  for (const bad of ["de", "EN", "", "null", "undefined"]) {
    const r = await get("/", `ms_locale=${bad}`);
    assert.equal(r.status, 200, `locale=${bad} must not break the page`);
    assert.ok((await r.text()).includes("Navigatie"), `locale=${bad} must fall back to Dutch`);
  }

  // 4. the switch endpoint persists the choice and round-trips both ways
  const setEn = await fetch(base + "/api/locale", { method: "POST", headers: { "Content-Type": "application/json", origin: base }, body: JSON.stringify({ lang: "en" }) });
  assert.equal(setEn.status, 200);
  const cookies = setEn.headers.getSetCookie?.() ?? [];
  const cookie = cookies.find((c) => c.startsWith("ms_locale="))?.split(";")[0];
  assert.ok(cookie, "switching must set an ms_locale cookie");
  const enAfter = await (await get("/", cookie)).text();
  assert.ok(enAfter.includes("Navigation"), "cookie from the switch endpoint must take effect");
  const setNl = await fetch(base + "/api/locale", { method: "POST", headers: { "Content-Type": "application/json", origin: base }, body: JSON.stringify({ lang: "nl" }) });
  assert.ok((setNl.headers.getSetCookie?.() ?? []).some((c) => c.startsWith("ms_locale=nl")), "switching back to nl must work too");

  // 5. invalid language in the payload is rejected, not stored
  const badLang = await fetch(base + "/api/locale", { method: "POST", headers: { "Content-Type": "application/json", origin: base }, body: JSON.stringify({ lang: "fr" }) });
  assert.equal(badLang.status, 400, "unsupported language must be rejected");

  // 6. bilingual content: EN visitor falls back to the Dutch source until a translation exists
  assert.ok(nid > 0 && bike, "fixtures must exist");
  const enFallback = await (await get("/", "ms_locale=en")).text();
  assert.ok(enFallback.includes("Plaats nieuwe motor in Enschede"), "EN visitor must see the Dutch title while no translation exists (documented fallback)");

  // 7. adding a translation makes English content visible; removing it restores the fallback
  db.prepare("INSERT INTO translations (entity, entity_id, field, lang, value) VALUES ('nieuws', ?, 'title', 'en', ?)").run(nid, "New motorcycle in stock at Enschede");
  const enTranslated = await (await get("/", "ms_locale=en")).text();
  assert.ok(enTranslated.includes("New motorcycle in stock at Enschede"), "EN visitor must see the translated title");
  assert.ok(!enTranslated.includes("Plaats nieuwe motor in Enschede"), "translated title must replace the Dutch one");
  // ...and the Dutch visitor never sees the English override
  const nlWhileEn = await (await get("/", "ms_locale=nl")).text();
  assert.ok(nlWhileEn.includes("Plaats nieuwe motor in Enschede"), "NL visitor must keep seeing the source text");
  db.prepare("DELETE FROM translations WHERE entity='nieuws' AND entity_id=? AND field='title'").run(nid);
  const enAfterDelete = await (await get("/", "ms_locale=en")).text();
  assert.ok(enAfterDelete.includes("Plaats nieuwe motor in Enschede"), "deleting the override must restore the Dutch source text");

 // 8. switching language preserves the current page (same URL, different chrome)
 if (bike) {
   const detailEn = await get(`/motoren/${bike.slug}`, "ms_locale=en");
   assert.equal(detailEn.status, 200, "detail page must render under EN cookie");
    const detailNl = await get(`/motoren/${bike.slug}`, "ms_locale=nl");
    assert.equal(detailNl.status, 200, "same URL must also render under the NL cookie (switching preserves the page)");
 }

  console.log("ALL GOOD");
} finally {
  server?.kill();
  db?.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}
