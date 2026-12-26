#!/usr/bin/env node
/**
 * Regression seed — /admin/users translation + create-form layout (2026-12-26).
 *
 * Incident: the users page was never migrated in i18n wave-3 (9ce71fc) — every
 * string was hardcoded English ("Add account", "Username", …) while the rest of
 * the admin shell resolves through t(lang, key) with Dutch fallback. The owner
 * reported the English button and a submit button that did not sit in line with
 * the fields (flex-wrap dropped it onto a stray line at narrow widths).
 *
 * Enforced here (pure source + live-dictionary scan, no server):
 *   1. every users.* key exists in BOTH dictionaries (silent-fallback parity),
 *   2. the Dutch wording the owner asked for: users.add = "Gebruiker toevoegen",
 *   3. the page imports t()/getAdminLang and routes its strings through them —
 *      no hardcoded English UI text left, role labels translated via users.role.*,
 *   4. the create form uses an items-end grid (button baseline-aligned with the
 *      fields at every width) instead of the old flex-wrap.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadAdminDicts } from "./admin-dicts.mjs";

const ROOT = process.cwd();
const { nl, en } = loadAdminDicts(ROOT);

// 1) parity for the users.* prefix
const userKeys = Object.keys(nl).filter((k) => k.startsWith("users."));
assert.ok(userKeys.length >= 10, `expected a full users.* block, found ${userKeys.length} NL keys`);
for (const k of userKeys) {
  assert.ok(en[k], `key ${k} missing from the EN dictionary`);
  assert.notEqual(nl[k], k, `${k} NL value must be translated text, not the key itself`);
}

// 2) the owner-requested Dutch wording
assert.equal(nl["users.add"], "Gebruiker toevoegen", "Dutch button wording");
assert.ok(en["users.add"], "EN counterpart exists");

// 3) page wiring — strings resolved through t(), nothing hardcoded English
const page = readFileSync(path.join(ROOT, "app", "admin", "(app)", "users", "page.tsx"), "utf8");
assert.match(page, /import \{ t \} from "@\/lib\/admin-i18n"/, "page imports t()");
assert.match(page, /getAdminLang/, "page resolves the per-admin language");
for (const key of ["users.add", "users.labelUsername", "users.labelPassword", "users.labelRole",
                   "users.intro", "users.colUser", "users.colRole", "users.save", "users.delete"]) {
  assert.match(page, new RegExp(`t\\(lang, "${key.replace(".", "\\.")}"\\)`), `page renders ${key} via t()`);
}
assert.match(page, /users\.role\./, "role options render through users.role.* labels");
assert.match(page, /users\.deleteConfirm"\)\.replace\("\{name\}"/, "confirm dialog interpolates {name} (placeholder guard)");
for (const leak of [">Add account<", ">Username<", ">Initial password<", ">Role<", ">Save<", ">Delete<"]) {
  assert.ok(!page.includes(leak), `hardcoded English UI text still present: ${leak}`);
}

// 4) create-form layout — grid with baseline-aligned submit, no flex-wrap stray line
const formMatch = page.match(/action=\{createUserAction\}[^>]*className=(?:\{`([^`]+)`\}|"([^"]+)")/);
assert.ok(formMatch, "create-user form found");
const formCls = (formMatch[1] ?? formMatch[2]) || "";
assert.match(formCls, /\bgrid\b/, "create form uses grid so columns are deterministic");
assert.match(formCls, /sm:items-end/, "submit button baseline-aligned with the fields");
assert.ok(!/flex-wrap/.test(formCls), "old flex-wrap layout (stray-line button) must be gone");

console.log("ALL GOOD");