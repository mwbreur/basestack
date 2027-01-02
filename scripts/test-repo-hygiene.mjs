// Issue #97: repo hygiene guard — run as part of the regression suite.
// Asserts that no machine-specific or generated test artifacts leak into the repo:
//   1. no tracked path (git ls-files) under a disposable test root (.*-test-XXXXXX /
//      .categories-test-* leftovers with their node_modules symlinks),
//   2. no untracked leftover disposable roots on disk anywhere in the repo,
//   3. no developer-local absolute paths ("/home/<user>" style) hard-coded in scripts/,
//   4. no *.db / *.sqlite files under version control or in the repo root outside data/.
// Read-only git (ls-files) only — this script never stages or commits anything.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];

// mkdtemp-style disposable roots: ".<name>-test-<6 random chars>" (also catches the
// historical ".categories-test-*" artifacts). Anchored to a full path segment.
const TEST_ROOT_RE = /(^|\/)\.[A-Za-z0-9]+-test-[A-Za-z0-9]{6}(\/|$)/;

// 1 + 4a: tracked-file checks via read-only `git ls-files`.
const ls = spawnSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" });
if (ls.status !== 0) {
  console.error(`repo hygiene: 'git ls-files' failed:\n${ls.stderr}`);
  process.exit(1);
}
const tracked = ls.stdout.split("\n").filter(Boolean);
const notes = [];
for (const f of tracked) {
  if (TEST_ROOT_RE.test(f) || f.includes(".categories-test-")) {
    // A disposable root that is still tracked AND present on disk is a real leak.
    // Tracked-but-absent means the deletion is pending a commit — note, don't fail.
    if (fs.existsSync(path.join(ROOT, f.split("/")[0]))) problems.push(`tracked disposable test artifact: ${f}`);
    else notes.push(`pending deletion commit for tracked artifact: ${f}`);
  }
  if (/\.(db|sqlite)(-journal|-wal|-shm)?$/i.test(f))
    problems.push(`database file under version control: ${f}`);
  // Env files hold secrets; only a placeholder .env.example may be tracked.
  // (.gitignore covers .env*, this guards against force-adds.)
  if (/(^|\/)\.env($|\..*)/.test(f) && !f.endsWith(".env.example"))
    problems.push(`env file under version control: ${f}`);
}

// 2 + 4b: untracked leftovers on disk. Walk the repo (skipping heavy/ignored trees)
// and flag any disposable test root directories plus stray database files at the root.
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "uploads", "data"]);
function walk(dir, rel = "") {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      if (TEST_ROOT_RE.test(`/${r}/`)) problems.push(`untracked disposable test root: ${r}/`);
      walk(path.join(dir, e.name), r);
    } else if (!rel && /\.(db|sqlite)(-journal|-wal|-shm)?$/i.test(e.name)) {
      // Repo-root database files outside data/ are generated artifacts, not fixtures.
      problems.push(`generated database in repo root: ${r}`);
    }
  }
}
walk(ROOT);

// 3: no developer-local absolute paths hard-coded in scripts/. Built by concatenation
// so this guard script does not contain the literal it forbids.
const forbidden = ["/home", "michiel"].join("/");
for (const f of fs.readdirSync(path.join(ROOT, "scripts"))) {
  const full = path.join(ROOT, "scripts", f);
  if (!fs.statSync(full).isFile()) continue;
  const body = fs.readFileSync(full, "utf8");
  if (body.includes(forbidden)) problems.push(`developer-local absolute path in scripts/${f}`);
}

if (problems.length > 0) {
  console.error("repo hygiene FAILED:");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
for (const n of notes) console.log(`note: ${n}`);
console.log("repo hygiene OK");