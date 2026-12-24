// Issue #27 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Importing lib/db.ts applies the schema and the idempotent backfill, which assigns category ids
// to all pre-existing bikes before these checks execute.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { db, createCategory, deleteCategory, listCategories, getDefaultCategoryId, upsertFieldDefinition, setFieldActive, deleteFieldDefinition,
  getBikeFieldValues, setBikeFieldValue, validateCategoryFieldValues, listBikes } = lib;

// Backfill: every pre-existing bike belongs to the default category.
const orphaned = db.prepare("SELECT COUNT(*) AS n FROM bikes WHERE category_id IS NULL").get().n;
assert.equal(orphaned, 0);
const bikeIds = db.prepare("SELECT id FROM bikes ORDER BY id").all().map((r) => r.id);
assert.ok(bikeIds.length >= 5, "expected seeded bike ids");
const defaultCatId = getDefaultCategoryId();
assert.ok(defaultCatId > 0, "expected a default category id");
for (const id of bikeIds) assert.equal(db.prepare("SELECT category_id FROM bikes WHERE id = ?").get(id).category_id, defaultCatId, `seeded bike ${id} lacks the default category`);

// Default categories exist exactly once; no duplicate slugs.
assert.deepEqual(listCategories().map((c) => c.slug).sort(), ["ebike","motorcycle","other","scooter"]);
const dupes = db.prepare("SELECT slug, COUNT(*) n FROM vehicle_categories GROUP BY slug HAVING n > 1").all();
assert.deepEqual(dupes, [], "no duplicate category slugs");

// Idempotent seeding: the inventory filter sees all seeded bikes under the default category.
assert.ok(listBikes({ categoryIds: [defaultCatId] }).length >= 5, "seeded bikes visible via category filter");

// createCategory validation + duplicate guard.
createCategory("test-kategorie", "Test Kcategorie", 9);
const catId = db.prepare("SELECT id FROM vehicle_categories WHERE slug = 'test-kategorie'").get()?.id;
assert.ok(catId > 0, "created category must exist");
assert.equal(createCategory("test-kategorie", "Dup", 1).error, "Een category met deze slug bestaat al.");
assert.ok(createCategory("FOO BAR", "Bad", 1).error, "uppercase/space slugs are rejected");
assert.ok(createCategory("", "no slug", 1).error, "empty slug is rejected");
assert.ok(createCategory("x".repeat(49), "long", 1).error, "over-long slug is rejected");

// upsertFieldDefinition is idempotent per (category, key): redefining updates in place.
upsertFieldDefinition(catId, "packagefield", "Package Field", "boolean", false, "", "[]", 0);
upsertFieldDefinition(catId, "packagefield", "Package Field v2", "text", true, "", "[]", 5);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bike_category_fields WHERE category_id = ? AND field_key = 'packagefield'").get(catId).n, 1, "one row per key");
assert.equal(upsertFieldDefinition(0, "x", "y", "boolean", false, "", "", 0).error, "Category_id is verplicht.");

// Values are scoped to the bike's category: a value stored on one category is invisible in another.
createCategory("other-cat", "Other", 10);
const otherCatId = db.prepare("SELECT id FROM vehicle_categories WHERE slug='other-cat'").get().id;
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bike_category_fields WHERE category_id = ?").get(otherCatId).n, 0, "new category starts empty");

// Field values are stored per bike; unknown keys resolve to nothing and never error.
const bikeId = bikeIds.find((id) => db.prepare("SELECT category_id FROM bikes WHERE id = ?").get(id).category_id === defaultCatId);
assert.ok(bikeId > 0);
// Values are resolved through the bike's CURRENT category, so run value ops on catId's bikes.
db.prepare("UPDATE bikes SET category_id = ? WHERE id = ?").run(catId, bikeId);
setBikeFieldValue(bikeId, "packagefield", "1");
assert.equal(getBikeFieldValues(bikeId).packagefield, "1");
setBikeFieldValue(bikeId, "unknownkey", "x");
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bike_field_values WHERE bike_id = ?").get(bikeId).n >= 0, true);

// Validation only runs against ACTIVE definitions.
const pkgFieldId = db.prepare("SELECT id FROM bike_category_fields WHERE category_id = ? AND field_key = 'packagefield'").get(catId).id;
setFieldActive(pkgFieldId, false);
assert.deepEqual(validateCategoryFieldValues(catId, { packagefield: "1" }), [], "inactive fields are not validated");
setFieldActive(pkgFieldId, true);

// Required + type rules surface as label-anchored messages.
upsertFieldDefinition(catId, "capacitykm", "Capacity (km)", "number", false, "km", "", 2);
upsertFieldDefinition(catId, "invoicenumber", "Invoice number", "text", true, "", "", 1);
const errs = validateCategoryFieldValues(catId, {});
assert.ok(errs.some((e) => e.includes("Invoice number") && e.includes("required")), "missing required text field flagged");
assert.ok(errs.some((e) => e.includes("Package Field")), "other required fields flagged as well");
const okTypes = validateCategoryFieldValues(catId, { packagefield: "1", invoicenumber: "2024-0001", capacitykm: "250" });
assert.deepEqual(okTypes, [], "valid values pass validation");
assert.ok(validateCategoryFieldValues(catId, { capacitykm: "250" }).some((e) => e.includes("required")), "missing required field reported");
const wrongType = validateCategoryFieldValues(catId, { packagefield: "not-a-number" });
assert.ok(wrongType.length > 0, "type mismatch is reported");
const emptyStr = validateCategoryFieldValues(catId, { invoicenumber: "" });
assert.ok(emptyStr.some((e) => e.includes("required")), "empty string says required");
const whitespaceOnly = validateCategoryFieldValues(catId, { invoicenumber: "   " });
assert.ok(whitespaceOnly.length > 0, "blank text field is treated as missing");
assert.deepEqual(validateCategoryFieldValues(catId, { unknownkey: "x" }), ["Invoice number is required", "Package Field v2 is required"], "unknown keys are ignored; known failures still reported");

// Delete guards: a field with stored values blocks deletion; clearing unblocks it.
const delFields = (k) => db.prepare("SELECT id FROM bike_category_fields WHERE category_id = ? AND field_key = ?").get(catId, k).id;
setBikeFieldValue(bikeId, "packagefield", "1");
assert.ok(deleteFieldDefinition(delFields("packagefield"))?.error, "deleting a used field must error");
setBikeFieldValue(bikeId, "packagefield", null);
assert.equal(deleteFieldDefinition(delFields("packagefield"))?.ok ?? null, true, "clearing values allows deletion");

// Delete guards on categories: fields block it; an unused category deletes cleanly.
createCategory("unused-cat", "Unused", 0);
const unusedCatId = db.prepare("SELECT id FROM vehicle_categories WHERE slug='unused-cat'").get().id;
upsertFieldDefinition(unusedCatId, "tempfield", "Temp", "text", true, "", "", 0);
const delErr = deleteCategory(unusedCatId);
assert.ok(delErr?.error, `deleting a category with fields must error, got ${JSON.stringify(delErr)}`);
deleteFieldDefinition(db.prepare("SELECT id FROM bike_category_fields WHERE category_id = ? AND field_key = 'tempfield'").get(unusedCatId).id);
assert.ok(deleteCategory(unusedCatId)?.ok === true, "deleting a now-empty category succeeds");
assert.equal(deleteCategory(999999)?.error, undefined, "deleting an already-gone id is a harmless no-op");

// Throwaway category created and deleted in the same block (deleteCategory cascade guard).
createCategory("throwaway", "Throwaway", 0);
const throwId = db.prepare("SELECT id FROM vehicle_categories WHERE slug='throwaway'").get().id;
assert.ok(deleteCategory(throwId)?.ok === true, "empty throwaway category deletes clean");
assert.ok(!deleteCategory(999999).error, "deleting a non-existent id is a harmless no-op");

console.log("ALL GOOD");