// Issue #38B: admin-managed announcement strip on a disposable installation.
// Settings are seeded via SQL (same pattern as test-locales/test-adminlang fixtures), the
// public site is fetched over HTTP, and the whole temp install is torn down afterwards —
// so the shared runner database never sees these rows.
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
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-announcement-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let server;
let db;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  // fresh disposable database — importing lib/db.ts creates the full schema (same as test-locales)
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });

  const Database = (await import("better-sqlite3")).default;
  db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  const setRow = (key, value) =>
    db.prepare("INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, value);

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

  // 1. disabled by default → no strip on a fresh install
  assert.ok(!(await getText()).includes("AANKONDIGING-TEST"), "strip must not render when unconfigured");

  // 2. enabled with text (+ destination) → the strip shows, and a valid relative dest becomes a link
  const marker = "AANKONDIGING-TEST-" + crypto.randomBytes(3).toString("hex");
  setRow("announcement_enabled", "true");
  setRow("announcement_text", marker);
  setRow("announcement_dest", "/ann-strip-test");
  const onHtml = await getText();
  assert.ok(onHtml.includes(marker), "enabled strip text must render on the homepage");
  // basePath-agnostic: .env.local may mount the app under a sub-path (portal deploy), in which case
  // Next prefixes <Link href> automatically — assert on the path suffix, not the literal string.
  assert.ok(/<a\b[^>]*href="[^"]*\/ann-strip-test"[^>]*>/.test(onHtml), "a valid relative destination must become a link");

  // 3. an absolute http(s) URL is also accepted as a destination
  setRow("announcement_dest", "https://example.com/actie?x=1&y=2");
  assert.ok((await getText()).includes('href="https://example.com/actie?x=1&amp;y=2"') || (await getText()).includes('href="https://example.com/actie?x=1&y=2"'), "http(s) destinations must be accepted");

  // 4. dangerous schemes are rejected at render time (defensive — the admin action validates on save too)
  setRow("announcement_dest", "javascript:alert(1)");
  const jsHtml = await getText();
  assert.ok(jsHtml.includes(marker), "the strip text must survive a rejected destination");
  assert.ok(!jsHtml.includes("javascript:"), "javascript: destinations must never render");
  setRow("announcement_dest", "data:text/html,<script>alert(1)</script>");
  assert.ok(!(await getText()).includes("data:text/html"), "data: destinations must never render");

  // 5. disabling hides the strip immediately (no cache — the layout is force-dynamic)
  setRow("announcement_enabled", "false");
  assert.ok(!(await getText()).includes(marker), "disabling must remove the strip from /");

  // 6. re-enabling with empty text renders nothing (text is required for the strip to show)
  setRow("announcement_enabled", "true");
  setRow("announcement_text", "");
  assert.ok(!(await getText()).includes(marker), "empty text must hide the strip even when enabled");

  console.log("ALL GOOD");
} finally {
  server?.kill();
  db?.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}
