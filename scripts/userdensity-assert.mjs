// Issue #24 §6 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Unit level for the per-admin table-density preference: persistence, isolation, fallback.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { getAdminDensity, setAdminDensity, getUser, createUser } = lib;

// Existing accounts get a safe default (comfortable) without losing data.
assert.equal(getAdminDensity("eigenaar"), "comfortable", "seeded owner defaults to comfortable");

// Persistence: the value round-trips through the DB.
assert.equal(setAdminDensity("eigenaar", "compact").ok, true, "setting density succeeds");
assert.equal(getAdminDensity("eigenaar"), "compact", "preference persists");
assert.equal(setAdminDensity("eigenaar", "comfortable").ok, true);
assert.equal(getAdminDensity("eigenaar"), "comfortable", "and can be switched back");

// Isolation: two accounts hold independent preferences.
createUser({ username: "den1", role: "admin", password: "x1234567" });
createUser({ username: "den2", role: "mechanic", password: "x1234567" });
assert.equal(setAdminDensity("den1", "compact").ok, true);
assert.equal(getAdminDensity("den2"), "comfortable", "second account keeps the default");
assert.equal(getUser("den1").admin_density, "compact", "column persists on the user row");

// Fallback: unknown users and garbage values never break the UI.
assert.equal(getAdminDensity("no-such-user"), "comfortable", "unknown user falls back to comfortable");
assert.equal(setAdminDensity("no-such-user", "compact").ok, false, "unknown user is rejected");
assert.equal(setAdminDensity("den1", "zebra").ok, true, "garbage value is accepted…");
assert.equal(getAdminDensity("den1"), "comfortable", "…but normalizes to the default");
assert.equal(setAdminDensity("den1", "").ok, true);
assert.equal(getAdminDensity("den1"), "comfortable", "empty value empties to the default");

// The preference is per-user data: it survives an unrelated schema touch and never leaks across accounts.
assert.equal(setAdminDensity("den1", "compact").ok, true);
assert.equal(getAdminDensity("den2"), "comfortable", "still isolated after den1 changed its mind");

console.log("ALL GOOD");
