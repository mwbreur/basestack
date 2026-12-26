// Issue #36: owner-configurable header + hero presentation on a disposable installation.
// Settings are seeded via SQL (settings-table upsert, same fixture pattern as the announcement
// and blocks tests), the public site is fetched over HTTP, and the temp install is torn down
// afterwards — so the shared runner database never sees these rows.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-presentation-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let server;
let db;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  // fresh disposable database — importing lib/db.ts creates the full schema
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });

  const Database = (await import("better-sqlite3")).default;
  db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  const setRow = (key, value) =>
    db.prepare("INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  const delRow = (key) => db.prepare("DELETE FROM settings WHERE key = ?").run(key);

  // pick a free port (same trick the runner and test-locales use)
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

  const getText = async () => (await fetch(base + "/")).text();
  /** The SSR'd <header ...> opening tag of the public chrome. */
  const headerTag = (html) => (html.match(/<header[^>]*>/) ?? [""])[0];
  // Link hrefs carry the build-time mount prefix (/unsloth/basestack/…), so assertions match on
  // the path suffix instead of an absolute string — portable across deploy shapes.
  const hasPathSuffix = (html, suffix) => [...html.matchAll(/href="([^"]*)"/g)].some((m) => m[1].endsWith(suffix));

  // 1. fresh install → the pre-#36 appearance is preserved byte-for-byte: sticky solid header,
  //    strong scrim, default CTA destinations (legacy-install parity, no migration needed)
  let html = await getText();
  assert.equal(headerTag(html), '<header class="sticky top-0 z-40 bg-ink/90 backdrop-blur border-b border-edge">');
  assert.ok(html.includes("via-ink/70"), "default hero scrim is the strong gradient");
  assert.ok(hasPathSuffix(html, "/motoren") && hasPathSuffix(html, "/inkoop"), "default CTA destinations render");

  // 2. transparent style drops the solid bg; an unset overlay keeps the default strong scrim
  setRow("header_style", "transparent");
  delRow("hero_overlay");
  html = await getText();
  assert.ok(!headerTag(html).includes("bg-ink/90"), "transparent header has no solid background");
  assert.ok(headerTag(html).includes("sticky top-0"), "transparent header stays sticky by default");
  assert.ok(html.includes("via-ink/70"), "unset overlay keeps the pre-#36 strong scrim");

  // 3. the contrast guard cannot be bypassed: transparent + explicit none clamps to subtle
  setRow("hero_overlay", "none");
  html = await getText();
  assert.ok(html.includes("via-ink/50") && !html.includes("via-ink/70"), "transparent + none clamps to a subtle scrim");

  // 4. glass style → frosted translucent header
  setRow("header_style", "glass");
  setRow("hero_overlay", "strong");
  html = await getText();
  assert.ok(headerTag(html).includes("backdrop-blur-xl"), "glass header uses the frost blur");
  assert.ok(headerTag(html).includes("bg-ink/50"), "glass header is translucent");

  // 5. sticky off → the header flows with the page instead of pinning
  setRow("header_sticky", "off");
  html = await getText();
  assert.ok(!headerTag(html).includes("sticky"), "sticky=off removes the pinned position classes");

  // 6. owner hero copy: title/subtitle render when set, vanish when cleared
  setRow("hero_title", "PRESET-TITLE-MARKER");
  setRow("hero_subtitle", "PRESET-SUBTITLE-MARKER");
  html = await getText();
  assert.ok(html.includes("PRESET-TITLE-MARKER"), "owner hero title renders");
  assert.ok(html.includes("PRESET-SUBTITLE-MARKER"), "owner hero subtitle renders");
  setRow("hero_title", "");
  setRow("hero_subtitle", "");
  html = await getText();
  assert.ok(!html.includes("PRESET-TITLE-MARKER") && !html.includes("PRESET-SUBTITLE-MARKER"), "clearing the title removes the override");

  // 7. CTA overrides: label + valid path render; javascript: is rejected at read time and the
  //    destination falls back to the default (never reaches an href)
  setRow("hero_cta1_label", "CTA1-LABEL-MARKER");
  setRow("hero_cta1_href", "/veelgestelde-vragen");
  setRow("hero_cta2_label", "");
  setRow("hero_cta2_href", "javascript:alert(document.cookie)");
  html = await getText();
  assert.ok(html.includes("CTA1-LABEL-MARKER"), "custom CTA 1 label renders");
  assert.ok(hasPathSuffix(html, "/veelgestelde-vragen"), "valid custom CTA destination renders");
  assert.ok(!html.includes("javascript:"), "javascript: CTA href never escapes the presentation layer");
  assert.ok(hasPathSuffix(html, "/inkoop"), "invalid CTA 2 href falls back to the default");

  // 8. clearing every touched key restores the default snapshot exactly (owner can always go back)
  for (const key of ["header_style", "hero_overlay", "header_sticky", "hero_title", "hero_subtitle", "hero_cta1_label", "hero_cta1_href", "hero_cta2_label", "hero_cta2_href"]) {
    delRow(key);
  }
  html = await getText();
  assert.equal(headerTag(html), '<header class="sticky top-0 z-40 bg-ink/90 backdrop-blur border-b border-edge">');
  assert.ok(html.includes("via-ink/70"), "default scrim is back after clearing all overrides");
  assert.ok(hasPathSuffix(html, "/motoren") && hasPathSuffix(html, "/inkoop"), "defaults resume after clearing all overrides");

  // 9. Showroom is strictly opt-in; real stock is shown and sold/hidden bikes are excluded.
  const insertBike = db.prepare("INSERT INTO bikes (slug, make, model, year, price_cents, mileage, status, hidden, created_at) VALUES (?, ?, 'Test', 2020, 745000, 31460, ?, ?, ?)");
  // Future timestamps: the runner seeds demo bikes with created_at=Date.now(), and the home page
  // featured slice is ORDER BY created_at DESC — an old constant would sink these rows out of it.
  const soon = Date.now() + 86400000;
  insertBike.run("showroom-live", "SHOWROOM-LIVE", "available", 0, soon);
  insertBike.run("showroom-sold", "SHOWROOM-SOLD", "sold", 0, soon + 1);
  insertBike.run("showroom-hidden", "SHOWROOM-HIDDEN", "available", 1, soon + 2);
  setRow("storefront_theme", "showroom");
  setRow("site_city", "Winterswijk");
  html = await getText();
  assert.ok(html.includes('data-storefront-theme="showroom"'));
  assert.ok(html.includes("Jouw volgende motor begint hier."));
  assert.ok(html.includes("Op afspraak in Winterswijk"));
  assert.ok(html.includes("showroom-bike-card") && html.includes("SHOWROOM-LIVE"));
  assert.ok(!html.includes("SHOWROOM-SOLD") && !html.includes("SHOWROOM-HIDDEN"));
  assert.ok(!html.includes('class="marquee-track'));
  assert.ok(html.includes("themes%2Fshowroom%2Fhero.webp") || html.includes("/themes/showroom/hero.webp"));
  const english = await (await fetch(base + "/", { headers: { Cookie: "ms_locale=en" } })).text();
  assert.ok(english.includes("Your next motorcycle starts here."));
  setRow("hero_title", "SHOWROOM-OWNER-TITLE");
  assert.ok((await getText()).includes("SHOWROOM-OWNER-TITLE"));
  delRow("hero_title");
  setRow("storefront_theme", "invalid");
  html = await getText();
  assert.ok(html.includes('data-storefront-theme="classic"'));
  assert.ok(html.includes('class="marquee-track'));
  delRow("storefront_theme");
  delRow("site_city");
  db.prepare("DELETE FROM bikes WHERE slug IN ('showroom-live','showroom-sold','showroom-hidden')").run();
} finally {
  db?.close();
  server?.kill();
  fs.rmSync(cwd, { recursive: true, force: true });
}

console.log("presentation and opt-in showroom checks passed");
