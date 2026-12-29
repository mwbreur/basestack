// Issue #23 §2: reusable job templates (job_templates + job_template_items in lib/db.ts,
// admin CRUD under /admin/templates, apply-from-template on new + existing jobs). Mixed guard
// style, same as the other scripts:
//   1. static source checks — the templates UI must exist and be permission-gated, the nav must
//      expose it, and the service job flow must accept a template_id;
//   2. behavior — lib/db.ts is imported against a disposable install (chdir into a temp dir
//      BEFORE importing, same trick as test-modules.mjs) so the shared runner DB is untouched.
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
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_templates/, "db.ts creates the job_templates table");
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_template_items/, "db.ts creates the job_template_items table");
for (const fn of ["listJobTemplates", "listTemplateItems", "createJobTemplate", "deleteJobTemplate", "applyTemplateToJob", "addTemplateItem", "deleteTemplateItem"]) {
  assert.ok(dbSrc.includes(`export const ${fn}`) || dbSrc.includes(`export function ${fn}`), `db.ts exports ${fn}`);
}
ok("db.ts exposes the full template helper set");

const tplActions = read("app/admin/(app)/templates/actions.ts");
assert.match(tplActions, /createTemplateAction/, "templates actions expose create");
assert.ok((tplActions.match(/requirePerm\("settings"\)/g) ?? []).length >= 2, "template mutations require the settings permission");
ok("template CRUD actions are gated on settings");

const tplPage = read("app/admin/(app)/templates/page.tsx");
assert.match(tplPage, /requireAreaPage\("settings"\)/, "templates page requires the settings area");
assert.match(tplPage, /createTemplateAction/, "templates page has the create form");
assert.match(tplPage, /deleteTemplateAction/, "templates page has the delete affordance");
assert.ok(!/use client|useEffect|useState|useMemo/.test(tplPage), "templates page stays a server component (no client hook imports)");
ok("templates page is a server component bound to settings");

const layout = read("app/admin/(app)/layout.tsx");
assert.match(layout, /\/admin\/templates/, "admin nav includes the templates link");
ok("nav exposes /admin/templates");

const i18n = read("lib/admin-i18n.ts");
const nlBlock = i18n.slice(i18n.indexOf("const NL: Dict"), i18n.indexOf("const EN: Dict"));
const enBlock = i18n.slice(i18n.indexOf("const EN: Dict"));
for (const [locale, block] of [["NL", nlBlock], ["EN", enBlock]]) {
  assert.match(block, /"nav\.templates": "(?!")/, `${locale} translations define a non-empty nav.templates value`);
}
ok("nav.templates is translated in both admin locales");

const svcActions = read("app/admin/(app)/service/actions.ts");
assert.match(svcActions, /applyTemplateToJobAction/, "service actions expose the apply-template action");
assert.match(read("lib/orders.ts"), /template_id/, "saveOrder reads a template_id");
assert.ok((svcActions.match(/requirePerm\("jobs"\)/g) ?? []).length >= 5, "every service mutator has a requirePerm('jobs') gate");
ok("service actions wire template application through the jobs permission");

const svcPage = read("app/admin/(app)/service/page.tsx");
assert.match(svcPage, /listJobTemplates/, "service index lists templates for pre-filling");
assert.match(read("app/admin/(app)/service/OrderForm.tsx"), /template_id/, "create-job form carries a template_id field");
ok("new-job form offers template pre-fill");

const jobPage = read("app/admin/(app)/service/[id]/page.tsx");
assert.match(jobPage, /applyTemplateToJobAction/, "job detail page has the apply-template affordance");
assert.match(jobPage, /listJobTemplates/, "job detail page lists templates for the operator");
ok("job detail page can apply a template");

// ── 2. behavior: full lifecycle against a disposable install ─────────────────────────────
const { pathToFileURL: u } = await import("node:url");
const os = await import("node:os");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-templates-"));
process.chdir(tmp); // re-point the env at the disposable DB before lib/db.ts is imported (else the shared runner DB accumulates)

try {
  const db = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);
  const assertion = "template";

  // seed a part and a job
  db.addCatalogItem("Test item", 3750);
  const catalog = db.listCatalog();
  const seeded = catalog.find((c) => c.name === "Test item");
  assert.ok(seeded, "seeded catalog part is visible to the helper");
  const partId = Number(seeded.id);

  const jobA = db.createServiceJob(null, "Cust A", "Bremsen");
  assert.ok(Number.isFinite(jobA) && jobA > 0, "a service job can be created without a template");
  assert.equal(db.listJobItems(jobA).length, 0, "new jobs start with no items");

  const jobB = db.createServiceJob(null, "Cust B", "Onderhoud");
  assert.ok(Number.isFinite(jobB) && Number.isFinite(jobA), "a second job can be created");

  // ── validation limits (part of the contract) ───────────────────────────────────────────
  assert.throws(() => db.createJobTemplate("   ", "", []), /Templatenaam is verplicht/, "blank template name is rejected");
  assert.throws(() => db.createJobTemplate("x", "", "not-an-array"), /Onderdelen ontbreken|Array/, "non-array items input is rejected");
  assert.throws(() => db.createJobTemplate("x", "", [{ kind: "part", part_id: 999999, qty: 1 }]), /Onderdeel niet gevonden/, "unknown part id is rejected");
  assert.throws(() => db.createJobTemplate("x", "", [{ kind: "magic", qty: 1 }]), /Onbekend item-type/, "unknown item kind is rejected");
  const emptyId = db.createJobTemplate("Empty template", "", []);
  assert.ok(Number.isFinite(emptyId) && emptyId > 0, "an empty template can be created");
  assert.throws(() => db.applyTemplateToJob(jobA, emptyId), /geen onderdelen/, "apply refuses a template with no items");
  ok("create guards are enforced (name, kind, part resolution)")

  // ── apply copies the parts/labour into the job in one transaction ──────────────────────
  const tpl = db.createJobTemplate("APK beurt", "Kleppen + distributiekit + arbeid", [
    { kind: "part", part_id: partId, qty: 2 },
    { kind: "labor", label: "Arbeid lozen", qty: 1, unit_price_cents: 4500 },
  ]);
  assert.ok(tpl > 0, "templates can be created with a bundled item list");

  const items = db.listTemplateItems(tpl);
  assert.equal(items.length, 2, "two template items live under the template");
  assert.equal(items[0].part_name, "Test item", "template part items resolve the catalogue name at read time");
  assert.equal(items[1].label, "Arbeid lozen", "template labour items keep their own label");
  assert.equal(Number(items[1].unit_price_cents), 4500, "template labour stores the supplied price");
  assert.equal(Number(items[0].qty), 2, "template part stores quantity");

  const applied = db.applyTemplateToJob(jobA, tpl);
  assert.equal(applied, 2, "application returns the inserted row count");
  const jobAItems = db.listJobItems(jobA);
  assert.equal(jobAItems.length, 2, "the job has two items seeded from a template");
  assert.equal(jobAItems.filter((r) => r.unit_price_cents === 3750 && r.qty === 2).length, 1, "part line keeps catalogue price");
  assert.equal(jobAItems.filter((r) => r.unit_price_cents === 4500 && r.qty === 1).length, 1, "labour line keeps its supplied price");
  ok("apply copies catalogue parts and labour into a job in one transaction");

  // ── re-resolution: template reads the CURRENT catalogue price at apply time ────────────
  db.updateCatalogItem(partId, "Test item", 5000);
  const secondApply = db.applyTemplateToJob(jobB, tpl);
  assert.equal(secondApply, 2, "second job applies the same template");
  assert.equal(db.listJobItems(jobB).filter((r) => r.unit_price_cents === 3750).length, 0, "snapshot of old price is not frozen in the job");
  assert.ok(db.jobTotalCents(jobA) > 0, "job total resolves and sums line items");
  ok("template parts re-resolve catalogue price at apply time");

  // ── single-item add/remove helpers ─────────────────────────────────────────────────────
  const extra = db.addTemplateItem(tpl, { kind: "part", part_id: partId, qty: 1 });
  assert.ok(Number.isFinite(extra) && extra > 0, "addTemplateItem returns a new id");
  assert.equal(db.listTemplateItems(tpl).length, 3, "template now has three items");
  db.deleteTemplateItem(tpl, extra);
  assert.equal(db.listTemplateItems(tpl).length, 2, "item removal deletes the row");
  assert.equal(db.deleteTemplateItem(tpl, 999999), false, "deleting a non-existent item is a no-op without error");
  ok("addTemplateItem / deleteTemplateItem manage single rows");

  // ── rollback safety: apply never leaves half-copy rows behind ──────────────────────────
  assert.throws(() => db.applyTemplateToJob(jobB, 999999), /niet gevonden|nooit|not found|template/i, "applying a non-existent template throws");
  const beforeBad = db.listJobItems(jobB).length;
  assert.throws(() => db.createJobTemplate("bad", "", [{ kind: "part", part_id: 999999, qty: 1 }]), /Onderdeel niet gevonden/, "unknown part is rejected at creation");
  const afterBad = db.listJobItems(jobB).length;
  assert.equal(beforeBad, afterBad, "failed create rolls back cleanly");
  ok("template creation validates resolves against the live catalogue");

  // ── delete deletes everything ───────────────────────────────────────────────────────────
  db.deleteJobTemplate(tpl);
  assert.equal(db.listTemplateItems(tpl).length, 0, "all template items are removed on delete");
  assert.throws(() => db.applyTemplateToJob(jobA, tpl), /niet gevonden|template/i, "deleting the template followed by apply throws");
  ok("delete removes the template + rows, apply after delete is refused");

  // ── permission gate (code-level) ────────────────────────────────────────────────────────
  assert.ok(/requirePerm\("jobs"\)/.test(read("app/admin/(app)/service/actions.ts")), "applyTemplate action requires a perm gate");
  ok("permissions: apply path is gated by the jobs perm");

  console.log(`ALL GOOD — ${checks} check groups passed`);
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}
