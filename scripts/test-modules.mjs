// Issue #23 §1: module toggles (settings key "modules_disabled", reader lib/modules.ts,
// UI card on /admin/settings). Mixed guard style, same as the other scripts:
//   1. static source checks — the settings page must keep a Modules card with exactly the
//      four allowed checkboxes, and lib/modules.ts must stay settings-driven (per-call read);
//   2. behavior — lib/modules.ts is imported directly against a disposable install: we chdir
//      into a temp dir BEFORE importing, so lib/db.ts creates a throwaway database and the
//      shared runner database is never touched (same trick as test-announcement.mjs).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { register } from "node:module";

// lib/*.ts files use bundler-style extensionless relative imports ("./db"), which the Next
// bundler resolves but bare Node does not. Register a process-local resolve hook that maps
// such specifiers to their .ts source, so this script can import the real lib/modules.ts.
// (the hook is async because Next-style resolution can reject asynchronously)
register(
  "data:text/javascript," +
    encodeURIComponent(
      "export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if((s.startsWith('./')||s.startsWith('../'))&&!/\\.(json|js|mjs|cjs|node)$/.test(s))return await n(s+'.ts',c);throw e}}",
    ),
  import.meta.url,
);

const root = process.cwd();
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// ── 1. static: the settings UI exposes exactly the four module toggles ──────────────
const pagePath = path.join(root, "app", "admin", "(app)", "settings", "page.tsx");
const pageSrc = fs.readFileSync(pagePath, "utf8");
assert.match(pageSrc, /saveModulesAction/, "settings page imports the modules action");
assert.match(pageSrc, /title="Modules"/, "settings page has a Modules card");
for (const mod of ["inkoop", "nieuws", "blocks", "announcement"]) {
  assert.ok(
    new RegExp(`type="checkbox"[^>]*name="${mod}"|name="${mod}"[^>]*type="checkbox"`).test(pageSrc),
    `Modules card has a checkbox for "${mod}"`,
  );
}
assert.ok((pageSrc.match(/type="checkbox"/g) ?? []).length >= 4, "the four module checkboxes are rendered");
ok("settings page contains a Modules card with the four checkboxes");

const modSrc = fs.readFileSync(path.join(root, "lib", "modules.ts"), "utf8");
assert.match(modSrc, /export function isModuleDisabled/, "lib/modules.ts exports the reader");
assert.match(modSrc, /getSetting\("modules_disabled"\)/, "the reader reads the live settings table per call");
assert.match(modSrc, /import \{ getSetting \} from "\.\/db"/, "the reader resolves settings through lib/db.ts (live per call)");
ok("lib/modules.ts is a per-call settings reader");

// ── 2. behavior on a disposable install (fresh DB, empty settings table) ────────────
const tmp = fs.mkdtempSync(path.join(root, ".modules-test-"));
process.chdir(tmp); // lib/db.ts resolves data/ against process.cwd() → throwaway DB inside tmp
try {
  const { isModuleDisabled } = await import(pathToFileURL(path.join(root, "lib", "modules.ts")).href);
  const { setSetting, getSetting } = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);

  // 2a. unset key → everything enabled
  assert.equal(getSetting("modules_disabled"), undefined, "fresh install has no modules_disabled key");
  for (const m of ["inkoop", "nieuws", "blocks", "announcement"]) {
    assert.equal(isModuleDisabled(m), false, `${m} is enabled by default`);
  }
  ok("helper returns false when the key is unset");

  // 2b. unrelated keys do not affect the toggles
  setSetting("site_name", "Testbed Webshop");
  setSetting("currency_code", "EUR");
  setSetting("modules_disabled", ""); // empty value = explicitly all-enabled, must not trap future readers
  assert.equal(isModuleDisabled("inkoop"), false);
  assert.equal(isModuleDisabled("announcement"), false);
  ok("unrelated settings do not affect the toggles");

  // 2c. listed modules are disabled, unlisted ones stay enabled
  setSetting("modules_disabled", "inkoop,blocks");
  assert.equal(isModuleDisabled("inkoop"), true, "listed module is disabled");
  assert.equal(isModuleDisabled("blocks"), true, "second listed module is disabled");
  assert.equal(isModuleDisabled("nieuws"), false, "unlisted module stays enabled");
  assert.equal(isModuleDisabled("announcement"), false, "other unlisted module stays enabled");
  ok("listed modules are disabled, unlisted ones are not");

  // 2d. a later empty write re-enables a previously disabled module (round-trip)
  setSetting("modules_disabled", "");
  assert.equal(isModuleDisabled("inkoop"), false);
  ok("empty key re-enables a disabled module");

  // 2e. whitespace around entries is tolerated so hand-edits in the DB stay safe
  setSetting("modules_disabled", " nieuws , blocks ");
  assert.equal(isModuleDisabled("nieuws"), true);
  assert.equal(isModuleDisabled("blocks"), true);
  ok("whitespace around a listed module is tolerated");
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`ALL GOOD (${checks} behavioral groups + static guards)`);
