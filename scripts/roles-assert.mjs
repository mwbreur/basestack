// Issue #30 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Importing lib/permissions.ts + lib/db.ts applies the schema (audit_log etc.) and loads the matrix.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const perm = await import(pathToFileURL(path.join(root, "lib/permissions.ts")).href);
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { hasPerm, ROLES, AREAS } = perm;
const { createUser, setUserRole, deleteUsersAccount, listUsers, listAudit, getUser } = lib;

// ── the matrix is exhaustive and deny-by-default ───────────────────────────
const expected = {
  owner:   AREAS,                                                  // wildcard
  admin:   AREAS.filter((a) => a !== "users"),                           // everything but staff accounts
  mechanic: ["vehicles", "inventory", "jobs", "appointments"],
  sales:   ["customers", "appointments", "invoices", "vehicles"],
};
for (const role of ROLES) {
  for (const area of AREAS) {
    assert.equal(hasPerm(role, area), expected[role].includes(area), `matrix ${role} × ${area}`);
  }
}
assert.equal(hasPerm("ghost", "customers"), false, "unknown role is denied");
assert.equal(hasPerm(null, "customers"), false, "null role is denied");
assert.equal(hasPerm(undefined, "users"), false, "undefined role is denied");

// ── account lifecycle + audit trail (db.ts guards) ─────────────────────────
const auditBefore = listAudit().length;
createUser({ username: "pechmotor", role: "mechanic", password: "test12345" });
assert.ok(getUser("pechmotor"), "created user is retrievable");
assert.equal(setUserRole("valkerijk", "admin", "eigenaar").ok, false, "unknown user should be rejected");
assert.equal(setUserRole("pechmotor", "sales", "eigenaar").ok, true);
assert.equal(getUser("pechmotor").role, "sales", "role change persists");
assert.equal(setUserRole("pechmotor", "mechanic", "eigenaar").ok, true, "and to revert");
assert.equal(deleteUsersAccount("valkerijk", "eigenaar").ok, false, "unknown delete is rejected");

// exactly one owner cannot be demoted nor deleted (lock-out protection)
assert.equal(setUserRole("eigenaar", "admin", "eigenaar").ok, false, "demoting the last owner is rejected");
assert.equal(deleteUsersAccount("eigenaar", "eigenaar").ok, false, "deleting the last owner is rejected");
assert.equal(setUserRole("pechmotor", "admin", "eigenaar").ok, true, "promotes a staff user to admin");
assert.equal(setUserRole("pechmotor", "owner", "eigenaar").ok, false, "does not assign owner via role change");

assert.ok(listAudit().length > auditBefore, "audit entries are added for user and role changes");
const actions = listAudit().map((r) => r.action);
assert.ok(actions.some((a) => a.startsWith("user.")), "user operations are audited");

console.log("ALL GOOD");
