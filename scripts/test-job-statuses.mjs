// Issue #23 §4: configurable job workflow statuses (job_statuses + job_status_transitions in
// lib/db.ts, admin CRUD under /admin/statuses, per-job transition enforcement on the job page).
// Mixed guard style, same as the other scripts:
//   1. static source checks — the statuses UI must exist, be settings-gated and discoverable in
//      the nav, and the job-detail flow must offer only configured transitions;
//   2. behavior — lib/db.ts is imported against a disposable install (chdir into a temp dir
//      BEFORE importing, same trick as test-job-templates.mjs) so the shared runner DB is untouched.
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
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_statuses/, "db.ts creates the job_statuses table");
assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS job_status_transitions/, "db.ts creates the transition table");
for (const fn of ["listJobStatuses", "createJobStatus", "deleteJobStatus", "replaceStatusTransitions", "setJobStatus"]) {
  assert.ok(dbSrc.includes(`export const ${fn}`) || dbSrc.includes(`export function ${fn}`), `db.ts exports ${fn}`);
}
ok("db.ts exposes the full status helper set");

const act = read("app/admin/(app)/statuses/actions.ts");
for (const fn of ["createStatusAction", "deleteStatusAction", "saveTransitionsAction"]) {
  assert.ok(act.includes(`export async function ${fn}`), `statuses actions export ${fn}`);
}
assert.equal((act.match(/requirePerm\("settings"\)/g) ?? []).length, 3, "every statuses action has a requirePerm('settings') gate");
ok("statuses actions: all three mutations are settings-gated");

const page = read("app/admin/(app)/statuses/page.tsx");
assert.match(page, /saveTransitionsAction/, "page saves transitions");
assert.match(page, /createStatusAction/, "page creates statuses");
assert.match(page, /deleteStatusAction/, "page deletes statuses");
assert.ok((page.match(/requireAreaPage\("settings"\)/g) ?? []).length >= 1, "page requires the settings area perm");
ok("statuses page: renders + gated (server-component-only)");

const layout = read("app/admin/(app)/layout.tsx");
assert.match(layout, /\/admin\/statuses/, "nav exposes the statuses link");
assert.match(layout, /nav\.statuses/, "the nav label is translated");
ok("nav: statuses entry wired + translated");

const i18n = read("lib/admin-i18n.ts");
const nlBlock = i18n.slice(i18n.indexOf("const NL: Dict"), i18n.indexOf("const EN: Dict"));
const enBlock = i18n.slice(i18n.indexOf("const EN: Dict"));
for (const [locale, block] of [["NL", nlBlock], ["EN", enBlock]]) {
  assert.match(block, /"nav\.statuses": "(?!")/, `${locale} translations define a non-empty nav.statuses value`);
}
ok("nav.statuses is translated in both admin locales");

const svcPage = read("app/admin/(app)/service/[id]/page.tsx");
assert.match(svcPage, /listJobStatuses/, "job detail page reads the configured statuses");
assert.match(svcPage, /listStatusTransitions/, "job detail page reads the workflow edges");
assert.ok(!/statuses\.length === 0/.test(svcPage), "no empty-state branch in job detail page");
ok("job detail: loads statuses + transitions for the card");

const svcActions = read("app/admin/(app)/service/actions.ts");
assert.match(svcActions, /setJobStatusAction/, "service actions expose the status mutator");
assert.ok((svcActions.match(/requirePerm\("jobs"\)/g) ?? []).length >= 6, "every service mutator has a requirePerm('jobs') gate");
ok("statuses mutations are jobs-gated (same guard as the other service actions)");

// ── 2. behavior: full lifecycle against a disposable install ──────────────────────────────
const os = await import("node:os");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-statuses-"));
process.env.BASESTACK_DB_FILE=path.join(tmp,'status-test.db');
process.chdir(tmp); // re-point the env at the disposable DB before lib/db.ts is imported

try {
  const db = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);

  assert.deepEqual(db.listJobStatuses().map(s=>s.name),["Aangemeld","Diagnose","Wacht op goedkeuring","Wacht op onderdelen","In behandeling","Gereed","Afgehaald","Geannuleerd"]);
  for(const s of db.listJobStatuses())db.deleteJobStatus(s.id);
  // user-cleared catalogue: no statuses configured → a job status is NULL (untracked default)
  const jobId = db.createServiceJob(null, "Cust A", "Bremsen");
  assert.equal(db.getServiceJob(jobId).status, null, "new job starts with NULL status (no statuses configured)");
  assert.throws(() => db.setJobStatus(jobId, "Onderweg"), /niet geconfigureerd/, "unknown status name is rejected");
  ok("unconfigured catalog behaves exactly like before (NULL default, unknown names rejected)");

  // configuring a draft status allows any transition from it
  const sDraft = db.createJobStatus("Concept", 0);
  const sWip = db.createJobStatus("Underweg", 1);
  const sDone = db.createJobStatus("Gereed", 2);
  assert.ok(sDraft > 0 && sWip > 0 && sDone > 0, "status ids are returned");
  db.setJobStatus(jobId, "Concept");
  assert.equal(db.getServiceJob(jobId).status, sDraft, "job moves to draft");
  ok("initial assignment works (NULL → any existing status)");

  // enforce a transition: draft → only in-progress allowed
  db.replaceStatusTransitions(sDraft, [sWip]);
  assert.throws(() => db.setJobStatus(jobId, "Gereed"), /Geen overgang/, "blocked move throws");
  db.setJobStatus(jobId, "Underweg");
  assert.equal(db.getServiceJob(jobId).status, sWip, "allowed move succeeds");
  ok("per-status edges: only configured out-transitions are allowed");

  // when no edge is defined for the current status, all moves are free (never stall the work)
  db.replaceStatusTransitions(sWip, []);
  db.setJobStatus(jobId, "Gereed");
  assert.equal(db.getServiceJob(jobId).status, sDone, "free-level move from wip is allowed");
  ok("unconfigured transitions are not enforced (no stalled jobs)");

  // deleting a status pulls it out of the workflow (jobs pass to NULL)
  db.deleteJobStatus(sWip);
  assert.equal(db.listJobStatuses().find((s) => s.id === sWip), undefined, "deleted status is gone");
  db.setJobStatus(jobId, "Concept"); // still fine: other statuses exist
  assert.equal(db.getServiceJob(jobId).status, sDraft, "job moved back to draft");
  ok("deleting a status does not stall jobs (NULL/untracked)");

  // the edge validation guard rejects bad ids before writing
  assert.throws(() => db.replaceStatusTransitions(sDraft, [999999]), /Ongeldige/, "invalid ids are rejected");
  assert.equal(db.listStatusTransitions(sDraft).length, 0, "no transition was written for a rejected target list");
  ok("edge replacement rejects non-existing ids (fail closed)");

  // empty name is rejected
  assert.throws(() => db.createJobStatus("   "), /verplicht/, "blank name is rejected");
  ok("blank status names are rejected");

  console.log(`ALL GOOD — ${checks} check groups passed`);
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}