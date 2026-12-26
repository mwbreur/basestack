#!/usr/bin/env node
// Issue #24 §5: category filter chips on the public inventory list (/motoren?cat=<slug>).
// The #27 scoping plumbing existed but had no public UI; this test pins the chip contract:
// fail-open on unknown slugs, archived categories drop out. (Unassigned bikes are swept into the
// default category on first import per #27 — pinned by categories-assert.mjs, not here.)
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
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-catfilter-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // Deterministic inventory: assign the first two seeded bikes to two known categories.
  const Database = (await import("better-sqlite3")).default;
  // The package's data file is named after the package (motoschurink.db), like every other test.
  const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  const ids = db.prepare("SELECT id, model FROM bikes ORDER BY id LIMIT 2").all();
  assert.equal(ids.length, 2, "seeder must provide at least two bikes");
  const [bikeA, bikeB] = ids; // A -> motorcycle (existing default), B -> custom (created here)
  db.prepare("INSERT OR IGNORE INTO vehicle_categories (slug, label) VALUES ('custom','Custom Works')").run();
  db.prepare("UPDATE bikes SET category_id=(SELECT id FROM vehicle_categories WHERE slug='motorcycle') WHERE id=?").run(bikeA.id);
  db.prepare("UPDATE bikes SET category_id=(SELECT id FROM vehicle_categories WHERE slug='custom') WHERE id=?").run(bikeB.id);
  db.close();

  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "ignore" });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await delay(150);
    try { up = (await fetch(base + "/motoren")).ok; } catch {}
  }
  assert.ok(up, "server did not come up");

  const get = async (p) => (await fetch(base + p)).text();

  // Baseline: unfiltered list shows both bikes, renders a chip per live category, and
  // marks exactly one chip current. (Hrefs are matched prefix-agnostically: the baked-in
  // build basePath may or may not render onto <Link> output depending on the install.)
  const all = await get("/motoren");
  assert.ok(all.includes(bikeA.model), "unfiltered list contains bike A");
  assert.ok(all.includes(bikeB.model), "unfiltered list contains bike B");
  assert.ok(all.includes("cat=custom"), "category chip for the custom category renders");
  assert.ok(all.includes("cat=motorcycle"), "category chip for the motorcycle category renders");
  assert.equal((all.match(/aria-current="true"/g) ?? []).length, 1, "exactly one chip is marked current when unfiltered");

  // Filtering by slug scopes the list (the #27 plumbing now has a UI).
  const custom = await get("/motoren?cat=custom");
  assert.ok(custom.includes(bikeB.model), "?cat=custom shows the custom-category bike");
  assert.ok(!custom.includes(bikeA.model), "?cat=custom excludes other categories' bikes");
  assert.ok(custom.includes('aria-current="true"'), "the active category chip is marked current");

  const moto = await get("/motoren?cat=motorcycle");
  assert.ok(moto.includes(bikeA.model), "?cat=motorcycle shows the motorcycle bike");
  assert.ok(!moto.includes(bikeB.model), "?cat=motorcycle excludes the custom bike");
  // NOTE: unassigned (NULL-category) bikes are folded into the default category by the
  // db.ts import-time backfill (#27), so they DO appear under ?cat=motorcycle — that sweep
  // is #27's contract and is asserted in categories-assert.mjs; not re-pinned here.

  // Fail-open: an unknown slug behaves like no filter at all.
  const bogus = await get("/motoren?cat=nope");
  assert.ok(bogus.includes(bikeA.model) && bogus.includes(bikeB.model), "unknown ?cat= falls back to the full list");

  // Archived categories drop out of the chip bar; their slug still fails open.
  const db2 = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  db2.prepare("UPDATE vehicle_categories SET archived=1 WHERE slug='custom'").run();
  db2.close();
  const archivedView = await get("/motoren");
  assert.ok(!archivedView.includes('href="/motoren?cat=custom"'), "archived category loses its chip");
  const archivedFilter = await get("/motoren?cat=custom");
  assert.ok(archivedFilter.includes(bikeA.model) && archivedFilter.includes(bikeB.model), "archived ?cat= fails open to the full list");

  console.log("ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}
