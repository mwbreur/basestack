// Issue #41 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Unit level for the per-admin language preference: persistence, isolation, fallback.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { createUser, getAdminLang, setAdminLang, getUser, listUsers } = lib;

// Existing accounts get a safe default (Dutch) without losing data.
assert.equal(getAdminLang("eigenaar"), "nl", "seeded owner defaults to Dutch");

// Persistence: the value round-trips through the DB.
assert.equal(setAdminLang("eigenaar", "en").ok, true, "setting a language succeeds");
assert.equal(getAdminLang("eigenaar"), "en", "preference persists");
assert.equal(setAdminLang("eigenaar", "nl").ok, true);
assert.equal(getAdminLang("eigenaar"), "nl", "and can be switched back");

// Isolation: two accounts hold independent preferences.
createUser({ username: "dbl1", role: "admin", password: "x1234567" });
createUser({ username: "dbl2", role: "mechanic", password: "x1234567" });
assert.equal(setAdminLang("dbl1", "en").ok, true);
assert.equal(setAdminLang("dbl2", "nl").ok, true);
assert.equal(getAdminLang("dbl1"), "en", "first admin sees English");
assert.equal(getAdminLang("dbl2"), "nl", "second admin stays Dutch");
assert.equal(getUser("dbl1").admin_lang, "en", "column persists on the user row");

// Fallback: unknown users and garbage values never break the UI.
assert.equal(getAdminLang("no-such-user"), "nl", "unknown user falls back to Dutch");
assert.equal(setAdminLang("no-such-user", "en").ok, false, "unknown user is rejected");
assert.equal(setAdminLang("dbl1", "de").ok, true, "garbage value is stored as…");
assert.equal(getAdminLang("dbl1"), "nl", "…but reads back as the Dutch default");
assert.equal(setAdminLang("dbl1", "").ok, true);
assert.equal(getAdminLang("dbl1"), "nl", "empty value empties to the default");

// The preference is per-user data: it survives an unrelated schema touch and never leaks across accounts.
const before = listUsers().length;
assert.ok(before >= 3, "all three accounts exist");
assert.equal(getAdminLang("eigenaar"), "nl", "owner preference untouched by other accounts' changes");

console.log("ALL GOOD");
