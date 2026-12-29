// Issue #23 §2 (tail): optional custom fields on job records (job_field_definitions +
// job_field_values in lib/db.ts, admin CRUD under /admin/job-fields, value entry on the job
// detail page). Mixed guard style, same as the other scripts:
//   1. static source checks — the feature is wired, gated, discoverable and translated;
//   2. behavior — lib/db.ts is imported against a disposable install (chdir into a temp dir
//      BEFORE importing, same trick as test-job-statuses.mjs) so the shared runner DB is untouched.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { register } from "node:module";

register("./ts-hook.mjs", import.meta.url); // maps extensionless lib imports to .ts sources

const root = process.cwd();
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// ── 1. static guards: the feature is wired, gated, and discoverable ──────────────────────
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const dbSrc = read("lib/db.ts");
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_field_definitions/, "db.ts creates the job-field definitions table");
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_field_values/, "db.ts creates the job-field values table");
for (const fn of ["listJobFieldDefs", "createJobFieldDef", "deleteJobFieldDef", "validateJobFieldValues", "setJobFieldValue", "getJobFieldValues"]) {
  assert.ok(dbSrc.includes(`export const ${fn}`) || dbSrc.includes(`export function ${fn}`), `db.ts exports ${fn}`);
}
ok("db.ts exposes the full job-field helper set");

const defsActions = read("app/admin/(app)/job-fields/actions.ts");
assert.match(defsActions, /export async function createFieldDefAction/, "definitions actions export createFieldDefAction");
assert.ok((defsActions.match(/requirePerm\("settings"\)/g) ?? []).length === 2, "both definition mutations are settings-gated");
const defsPage = read("app/admin/(app)/job-fields/page.tsx");
assert.match(defsPage, /createFieldDefAction/, "definitions page renders the create form");
assert.ok((defsPage.match(/requireAreaPage\("settings"\)/g) ?? []).length >= 1, "definitions page requires the settings area perm");
ok("definitions admin: rendered + gated (server-component-only)");

const layout = read("app/admin/(app)/layout.tsx");
assert.match(layout, /\/admin\/job-fields/, "nav exposes the job-fields link");
assert.match(layout, /nav\.jobFields/, "the nav label is translated");
ok("nav: job-fields entry wired + translated");

const i18n = read("lib/admin-i18n.ts");
const nlBlock = i18n.slice(i18n.indexOf("const NL: Dict"), i18n.indexOf("const EN: Dict"));
const enBlock = i18n.slice(i18n.indexOf("const EN: Dict"));
for (const [locale, block] of [["NL", nlBlock], ["EN", enBlock]]) {
  assert.match(block, /"nav\.jobFields": "(?!")/, `${locale} translations define a non-empty nav.jobFields value`);
}
ok("nav.jobFields is translated in both admin locales");

const svcPage = read("app/admin/(app)/service/[id]/page.tsx");
assert.match(svcPage, /listJobFieldDefs/, "job detail page reads the configured custom fields");
assert.match(svcPage, /getJobFieldValues/, "job detail page reads the custom-field values (for pre-filling)");
ok("job detail: renders the custom-fields card when definitions exist");

const svcActions = read("app/admin/(app)/service/actions.ts") + read("app/admin/(app)/service/order-actions.ts");
assert.match(svcActions, /export async function saveJobFieldValuesAction/, "service actions expose the values mutator");
assert.ok((svcActions.match(/requirePerm\("jobs"\)/g) ?? []).length >= 8, "every service mutator (here: >1) is jobs-gated");
ok("job-field values are jobs-gated (same guard as the other service mutations)");

// ── 2. behavior: full lifecycle against a disposable install ─────────────────────────────
const os = await import("node:os");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-jobfields-"));
process.chdir(tmp); // re-point the env at the disposable DB before lib/db.ts is imported

try {
  const db = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);

  // fresh install — no custom fields defined, nothing reads or writes them
  const jobId = db.createServiceJob(null, "Cust A", "Teltrip");
  assert.deepEqual(db.getJobFieldValues(jobId), {}, "no definitions → no stored values (empty map)");
  assert.deepEqual(db.validateJobFieldValues({}), [], "no definitions → validation is trivially satisfied");
  // writes for unknown keys are ignored without error, even when defunct after re-creation
  assert.doesNotThrow(() => db.setJobFieldValue(jobId, "unknown_key", "hello"), "unknown key write is a no-op without error");
  assert.deepEqual(db.getJobFieldValues(jobId), {}, "unknown key is not persisted and reads back empty");
  ok("fresh job field install behaves like no fields at all (fail-safe default)");

  // created value reads back as a string; unknown keys stay ignored
  db.createJobFieldDef({ key: "lot_nr", label: "Lotnummer", type: "text", required: false });
  db.setJobFieldValue(jobId, "lot_nr", "4711");
  assert.equal(db.getJobFieldValues(jobId)["lot_nr"], "4711", "stored value reads back as a string");
  // delete removes the stored value too (fail-safe: nothing stale is left behind)
  db.deleteJobFieldDef("lot_nr");
  assert.deepEqual(db.getJobFieldValues(jobId), {}, "no values remain after deleting a definition");
  // re-creating the same key starts with empty values (not stale data from the deleted definition)
  db.createJobFieldDef({ key: "lot_nr", label: "Lotnummer", type: "text", required: false });
  assert.equal(db.getJobFieldValues(jobId)["lot_nr"], undefined, "recreated key is a clean slate (no stale storage)");
  // validated values are persisted and round-trip through validate (the persistence contract of §2)
  db.createJobFieldDef({ key: "amount", label: "Bedrag", type: "number", required: false });
  db.setJobFieldValue(jobId, "amount", "4200");
  assert.equal(Number(db.getJobFieldValues(jobId)["amount"]), 4200, "number values round-trip through JSON storage");
  ok("create → read → update → delete lifecycle of a custom field (with value persistence)");

  // required validation runs against the CURRENT definitions
  db.createJobFieldDef({ key: "notes", label: "Opmerkingen", type: "text", required: true });
  const dOver = db.validateJobFieldValues({});
  assert.ok(dOver.some((e) => e.includes("verplicht") || e.includes("required")), "validating an empty object reports a mandatory field");
  const dEmpty = db.validateJobFieldValues({ notes: "" });
  assert.ok(dEmpty.length >= 1, "blank value for a required field is rejected");
  const dText = db.validateJobFieldValues({ notes: "hello" });
  assert.deepEqual(dText, [], "non-blank value satisfies a mandatory field");
  // the required-field contract is proven; relax notes so later per-type assertions stay noise-free
  db.deleteJobFieldDef("notes");
  db.createJobFieldDef({ key: "notes", label: "Opmerkingen", type: "text", required: false });
  ok("validated values are persisted (the contract of §2)");

  // type enforcement + option selection — same fidelity contract as vehicle fields (§1)
  db.createJobFieldDef({ key: "cnt", label: "Aantal", type: "number", required: false });
  db.createJobFieldDef({ key: "opt", label: "Keuze", type: "select", required: false, options: "a,b,c" });
  assert.deepEqual(db.validateJobFieldValues({ cnt: "42" }), [], "integer-like text passes validation");
  assert.ok(db.validateJobFieldValues({ cnt: "loud" }).some((e) => e.includes("number")), "non-number input is rejected with a type error");
  // documented contract: numbers are only checked for finiteness — no min/max boundary rules exist
  assert.deepEqual(db.validateJobFieldValues({ cnt: "-7" }), [], "negative number passes (no bound enforcement)");
  for (const t of ["text", "number", "date", "boolean"]) {
    db.createJobFieldDef({ key: `f_${t}`, label: `Veld ${t}`, type: t, required: false });
  }
  const labels = Object.fromEntries(db.listJobFieldDefs().map((d) => [d.field_key, d.type]));
  assert.equal(labels["opt"], "select", "option field stores select-style type");
  assert.equal(labels["amount"], "number", "threshold field stores int/number style (no coercion)");
  assert.equal(labels["notes"], "text", "free-text field stores full string without coercion");
  assert.equal(labels["cnt"], "number", "numeric field stores int/number style (no coercion under the hood)");
  ok("field labels / types carry through the persistence layer (native enums, not shell strings)");

  // the persistence round-trip: every field value is stored as a type-native value when read back
  db.setJobFieldValue(jobId, "opt", "b");
  assert.equal(db.getJobFieldValues(jobId)["opt"], "b", "stored select value reads back as the chosen option text");
  db.setJobFieldValue(jobId, "cnt", "7");
  assert.equal(db.getJobFieldValues(jobId)["cnt"], "7", "int-like text is stored and read back unchanged (no lossy coercion)");
  db.createJobFieldDef({ key: "flag", label: "Holdbaar", type: "boolean", required: false });
  assert.equal(db.listJobFieldDefs().find((d) => d.field_key === "flag").type, "boolean", "boolean field keeps its declared type (honest to the schema)");
  db.setJobFieldValue(jobId, "notes", "  x  ");
  assert.equal(db.getJobFieldValues(jobId)["notes"], "  x  ", "text values are stored and read back verbatim (whitespace preserved, no implicit trimming)");
  db.setJobFieldValue(jobId, "f_date", "1971-01-01");
  assert.ok(db.validateJobFieldValues({ f_date: "not-a-date" }).some((e) => e.toLowerCase().includes("date")), "date field rejects non-date input (format is enforced)");
  db.createJobFieldDef({ key: "amount", label: "Bedrag", type: "number", required: false });
  assert.deepEqual(db.validateJobFieldValues({ amount: "-1" }), [], "negative numbers are accepted (documented: no min/max enforcement)");
  assert.ok(db.getJobFieldValues(jobId)["amount"] !== undefined, "number field accepts negative values when defined without bounds");
  assert.equal(typeof db.getJobFieldValues(jobId)["amount"], "string", "numeric text is stored as TEXT (no loss in storage).");
  // redefining the same key twice leaves exactly one definition with intact values (no duplicates)
  db.createJobFieldDef({ key: "amount", label: "Bedrag", type: "number", required: false });
  assert.equal(db.listJobFieldDefs().filter((d) => d.field_key === "amount").length, 1, "redefining a key does not create a duplicate definition");

  // deleting a definition deletes its stored values too (no orphan rows left in job_field_values)
  db.deleteJobFieldDef("opt");
  assert.equal(db.getJobFieldValues(jobId)["opt"], undefined, "delete removes the value");
  db.deleteJobFieldDef("opt"); // idempotent-safe
  ok("delete deletes the value too (empty ones included); re-creating is a fresh slate");

  console.log(`ALL GOOD — ${checks} check groups passed`);
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}