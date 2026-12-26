// Regression seed (owner bug, 2026-12-26): Admin ▸ Nieuwsbrief rendered "signed up on 21-1-1970"
// because every table in lib/db.ts stores created_at/updated_at as Unix epoch SECONDS
// (strftime('%s','now') / Math.floor(Date.now()/1000)) while the page did `new Date(r.created_at)` —
// JS Date takes MILLISECONDS, so 1798313341 became Jan 21 1970 instead of Dec 26 2026.
// Every other surface multiplies by 1000; this guard keeps that invariant repo-wide.
//
// Static scan: flag any `new Date(<bare identifier>)` whose argument looks like an epoch-seconds
// column (snake_case *_at / *_ts) or a conventional seconds param (ts, sec, s). Arguments with
// arithmetic (e.g. `r.created_at * 1000`) simply don't match the bare-identifier pattern, so a
// hit here is always an unconverted epoch value. Single-line calls only — matches repo style.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];

function* sourceFiles(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules" || ent.name.startsWith(".")) continue;
      yield* sourceFiles(p);
    } else if (/\.tsx?$/.test(ent.name)) {
      yield p;
    }
  }
}

// new Date(<bare dotted identifier>) — no arithmetic inside the call.
const CALL_RE = /new Date\(\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\)/g;

for (const dir of ["app", "lib"]) {
  for (const file of sourceFiles(path.join(ROOT, dir))) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const m of line.matchAll(CALL_RE)) {
        const arg = m[1];
        const looksLikeEpochSeconds = /_(at|ts)$/.test(arg) || /^(ts|sec|s)$/.test(arg);
        if (looksLikeEpochSeconds) {
          problems.push(
            `${path.relative(ROOT, file)}:${i + 1}: new Date(${arg}) — epoch-seconds value passed to Date without * 1000`,
          );
        }
      }
    });
  }
}

if (problems.length) {
  console.error("epoch rendering guard: bare-epoch new Date(...) calls found:\n" + problems.join("\n"));
  process.exit(1);
}
console.log("epoch rendering guard: all epoch-second values converted before new Date() ✓");