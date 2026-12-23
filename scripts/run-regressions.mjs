#!/usr/bin/env node
/**
 * Regression-test runner — the single source of truth for "how regressions run".
 *
 * Boots a production server (`next start`) on a free port, waits until it answers,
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

const ROOT = process.cwd();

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
const BASE = `http://localhost:${PORT}`;

// The app reads BASE_PATH from the environment (process env wins over .env.local),
// so an empty value serves at the root path — no sub-path config needed in CI.
const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), BASE_PATH: "" },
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

if (!(await waitReady())) {
  console.error(`run-regressions: server did not answer within 90s on ${BASE}\n--- server log ---\n${serverLog.slice(-2000)}`);
  server.kill("SIGTERM");
  process.exit(1);
}

let failed = 0;
for (const name of scripts) {
  console.log(`\n=== ${name} ===`);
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
