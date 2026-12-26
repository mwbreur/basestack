// Issue #27: bike-category taxonomy on a disposable installation.
// Verifies the seed-backfill, category CRUD semantics and field-value storage rules.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-categories-test-"));
let seedOk = false;
// Issue #97: cleanup is unconditional — setup failures, seed failures and assertion
// failures all remove the disposable root (it lives under os.tmpdir(), never in-repo).
// The exit hook is a safety net for signal kills that skip finally blocks.
process.on("exit", () => { try { fs.rmSync(cwd, { recursive: true, force: true }); } catch {} });
try {
  // node_modules symlink so better-sqlite3 resolves inside the disposable install.
  for (const name of ["node_modules"])
    fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync("scripts/seed.mjs", path.join(cwd, "scripts/seed.mjs"));
  // First pass creates the schema + default categories; seeding runs afterwards so the
  // assertion child's import of lib/db.ts backfills category ids onto all seeded bikes.
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd });
  seedOk = true;

  const out = execFileSync(
    process.execPath,
    [path.join(root, "scripts/categories-assert.mjs"), root],
    { cwd, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/);
} finally {
  if (!seedOk) console.error("SEED FAILED");
  fs.rmSync(cwd, { recursive: true, force: true });
}
console.log("categories test OK");