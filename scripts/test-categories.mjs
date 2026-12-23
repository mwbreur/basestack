// Issue #27: bike-category taxonomy on a disposable installation.
// Verifies the seed-backfill, category CRUD semantics and field-value storage rules.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(root, ".categories-test-"));
let seedOk = false;
try {
  // node_modules symlink so better-sqlite3 resolves inside the disposable install.
  for (const name of ["node_modules"])
    fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync("scripts/seed.mjs", path.join(cwd, "scripts/seed.mjs"));
  // First pass creates the schema + default categories; seeding runs afterwards so the
  // assertion child's import of lib/db.ts backfills category ids onto all seeded bikes.
  execFileSync(process.execPath, ["--experimental-strip-types", path.join(root, "lib/db.ts")], { cwd });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd });
  seedOk = true;

  const out = execFileSync(
    process.execPath,
    ["--experimental-strip-types", path.join(root, "scripts/categories-assert.mjs"), root],
    { cwd, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/);
} finally {
  if (!seedOk) console.error("SEED FAILED");
  else fs.rmSync(cwd, { recursive: true, force: true });
}
console.log("categories test OK");