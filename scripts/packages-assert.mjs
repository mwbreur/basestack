// Issue #26 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Importing lib/db.ts applies the schema (service_packages table is created there).
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { db, createPackage, updatePackage, setPackagePublished, setPackageArchived, deletePackage, reorderPackages, publicPackages, adminPackages } = lib;

// ── validation: every guard in validatePackage rejects bad input ──────────
assert.ok(createPackage({ name: "  " }).error, "empty name rejected");
assert.ok(createPackage({ name: "x".repeat(121) }).error, "overlong name rejected");
assert.ok(createPackage({ name: "ok", price_cents: -5 }).error, "negative price rejected");
assert.ok(createPackage({ name: "ok", price_cents: 1.5 }).error, "fractional price rejected");
assert.ok(createPackage({ name: "ok", duration_minutes: 0 }).error, "zero duration rejected");
assert.ok(createPackage({ name: "ok", duration_minutes: -5 }).error, "negative duration rejected");
assert.ok(createPackage({ name: "ok", duration_minutes: 999 }).error, "overlong duration rejected");
assert.ok(createPackage({ name: "ok", vat_rate: 2 }).error, "invalid VAT rate rejects");
assert.ok(createPackage({ name: "ok", vat_rate: -0.5 }).error, "negative VAT rate rejects");

// ── draft stays off the public list until published ────────────────────────
const draft = createPackage({ name: "Draft package", description: "internal", price_cents: 100, duration_minutes: 30 });
assert.ok(draft.ok, `draft creation failed: ${JSON.stringify(draft)}`);
assert.equal(publicPackages().find((p) => p.id === draft.id), undefined, "draft is invisible to the public");

const listed = createPackage({ name: "Published package", description: "live", price_cents: 5000, duration_minutes: 90, vat_rate: 0.09, published: true });
assert.ok(listed.ok, `published package creation failed: ${JSON.stringify(listed)}`);
assert.equal(publicPackages().find((p) => p.id === listed.id)?.name, "Published package", "display name is read from the content table");
assert.equal(setPackagePublished(listed.id, false).ok, true, "unpublishing works");
assert.equal(publicPackages().some((p) => p.id === listed.id), false, "excluded from public right after unpublishing");
assert.equal(setPackagePublished(listed.id, true).ok, true, "republishing works");

// ── plain names are accepted ─────────────────────────────────────────────────
assert.equal(createPackage({ name: "x" }).error, undefined, "plain name is allowed");

const pub = createPackage({ name: "Original", description: "hi", price_cents: 10, duration_minutes: 5, vat_rate: 0.21 });
assert.equal(updatePackage(pub.id, { description: "updated" }).ok, true, "edit description");
assert.equal(adminPackages().find((p) => p.id === pub.id).description, "updated", "edited description is visible in the content table");
assert.equal(updatePackage(pub.id, { price_cents: 99 }).ok, true, "edit price");
assert.equal(updatePackage(pub.id, { duration_minutes: 45 }).ok, true, "edit duration");
assert.equal(updatePackage(pub.id, { vat_rate: 0 }).ok, true, "edit vat");
assert.equal(updatePackage(pub.id, { name: "Renamed" }).ok, true, "rename name");
assert.equal(updatePackage(pub.id, { published: true }).ok, true, "publish");
assert.equal(updatePackage(pub.id, { archived: true }).ok, true, "archive");
assert.equal(setPackagePublished(pub.id, false).ok, true, "unpublish");
// the renamed package persists under its new name in the admin list
assert.ok(adminPackages().some((p) => p.id === pub.id && p.name === "Renamed"), "renamed package shows under its new name in the admin list");

// ── deletion semantics: one delete removes the row, repeat deletes fail ──────
assert.ok(deletePackage(draft.id).ok, "delete deletes a package");
assert.ok(deletePackage(draft.id).error, "deleting an already-deleted package reports an error");
assert.equal(deletePackage(listed.id).ok, true, "delete a published package");
assert.equal(deletePackage(pub.id).error, undefined, "delete package that does not exist");

// ── reorder works and is idempotent ────────────────────────────────────────
assert.equal(reorderPackages([pub.id, draft.id]).ok, true);
assert.equal(reorderPackages([pub.id, draft.id]).ok, true, "reorder is idempotent");

console.log("ALL GOOD");
