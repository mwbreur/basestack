#!/usr/bin/env node
/**
 * Regression-test runner — the single source of truth for "how regressions run".
 *
 * Boots a production server (`npm start`) on a free port, waits until it answers,
 * then runs every scripts/test-*.mjs in turn against it. Each regression script must
 * read its target from process.env.BASE (they all do) and exit non-zero on failure;
 * this runner propagates that: any failing script fails the whole run.
 *
 * Usage:  node scripts/run-regressions.mjs   (same as `npm test` minus typecheck/build)
 * CI (.github/workflows/ci.yml) runs exactly this after type-check + build.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

// Script-relative root: the suite works no matter which folder it is invoked from
// (test scripts are spawned below with cwd: ROOT, so they inherit this resolution).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;

// The app reads BASE_PATH from the environment (process env wins over .env.local),
// so an empty value serves at the root path — no sub-path config needed in CI.
const server = spawn(process.execPath, ["server.mjs", "-H", "127.0.0.1", "-p", String(PORT)], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), BASESTACK_TRUSTED_PROXY: "127.0.0.1", BASE_PATH: "" },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => { serverLog += d; });
server.stderr.on("data", (d) => { serverLog += d; });

async function waitReady(timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + "/", { method: "GET" });
      if (res.status < 500) return true; // any non-5xx answer means the server is up
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const scripts = fs.readdirSync(path.join(ROOT, "scripts")).filter((f) => /^test-.*\.mjs$/.test(f)).sort();
if (scripts.length === 0) {
  console.log("run-regressions: no scripts/test-*.mjs found — nothing to run.");
  server.kill("SIGTERM");
  process.exit(0);
}

// All scripts share this one server + SQLite database, so abuse-control state
// would otherwise leak between them: e.g. test-form-throttle deliberately
// exhausts the inkoop throttle window, which would make a later script's
// first submission come back throttled. Every script therefore starts from
// a clean slate (throttle windows and dedupe fingerprints are cleared).
function resetAbuseState() {
  const dbPath = path.join(ROOT, "data", "motoschurink.db");
  if (!fs.existsSync(dbPath)) return;
  try {
    const db = new Database(dbPath);
    db.exec("DELETE FROM form_throttle; DELETE FROM form_fingerprints;");
    db.close();
  } catch { /* tables not created yet (first run before any form action) */ }
}

if (!(await waitReady())) {
  console.error(`run-regressions: server did not answer within 90s on ${BASE}\n--- server log ---\n${serverLog.slice(-2000)}`);
  server.kill("SIGTERM");
  process.exit(1);
}

let failed = 0;
for (const name of scripts) {
  console.log(`\n=== ${name} ===`);
  resetAbuseState();
  const code = await new Promise((resolve) => {
    const child = spawn("node", [path.join("scripts", name)], {
      cwd: ROOT,
      env: { ...process.env, BASE },
      stdio: "inherit",
    });
    child.on("exit", (c) => resolve(c ?? 0));
  });
  if (code !== 0) {
    failed++;
    console.error(`run-regressions: ${name} exited with code ${code}`);
  }
}

server.kill("SIGTERM");
console.log(`\nrun-regressions: ${scripts.length - failed}/${scripts.length} scripts passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
