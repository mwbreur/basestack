// Issue #99: customer & motorcycle timeline guards.
// Pure-function assertions on lib/timeline.ts with FAKE injected readers (no server, no db),
// mirroring scripts/test-storefront-playground.mjs: chronological derivation, correct
// customer/bike association, restricted-field stripping for roles without rights, and the
// empty-history case. ALWAYS re-execs under scripts/ts-register.mjs — even on nodes with
// native type-stripping — because Node's native loader never resolves extensionless relative
// specifiers ("./permissions") inside lib/*.ts sources; that is exactly how the CI matrix
// (node 24/26 compile TS in) died with ERR_MODULE_NOT_FOUND. The shared hook gives every
// node version the same resolution + transpile path.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { loadAdminDicts } from "./admin-dicts.mjs";

const ROOT = process.cwd();

// ── re-exec under the TS register (always — see header) ──────────────────────────────
if (!process.env.BS_TS_REGISTERED) {
  const self = new URL(import.meta.url).pathname;
  try {
    const out = execFileSync(process.execPath, ["--import", "./scripts/ts-register.mjs", self], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, BS_TS_REGISTERED: "1" },
    });
    process.stdout.write(out);
  } catch (e) {
    process.stdout.write(e.stdout ?? "");
    process.stderr.write(e.stderr ?? String(e));
    process.exit(1);
  }
  process.exit(0);
}

const { collectCustomerTimeline, collectBikeTimeline, formatAmount, matchesIdentity } =
  await import(new URL("../lib/timeline.ts", import.meta.url).href);

// ── fake readers: two customers, two bikes, jobs, documents ──────────────────────────
const sec = (s) => s; // epoch seconds, like every *_at column in lib/db.ts
const enquiries = [
  { source: "inkoop", id: 1, name: "Jan Jansen", phone: "06-11111111", email: "jan@example.nl", topic: "12-ABC-3", received_at: sec(1000), status: "gecontacteerd" },
  { source: "afspraak", id: 2, name: "Jan Jansen", phone: "06-11111111", email: "jan@example.nl", topic: "2027-03-01", received_at: sec(2000), reminder_sent: 1 },
  { source: "inkoop", id: 3, name: "Pietje Puls", phone: "06-22222222", email: "pief@example.nl", topic: "99-ZZZ-9", received_at: sec(1500), status: "nieuw" },
];
const notes = {
  "inkoop:1": [{ entity: "inkoop", entity_id: 1, note: "Belangstellende verkoper, apk tot okt.", created_at: sec(1200) }],
  "afspraak:2": [{ entity: "afspraak", entity_id: 2, note: "Testrit ingepland.", created_at: sec(2100) }],
};
const jobs = [
  { id: 10, bike_id: 5, customer_name: "Jan Jansen", description: "Beurt + remmen", created_at: sec(3000) },
  { id: 11, bike_id: 6, customer_name: "Pietje Puls", description: "APK afkeuren", created_at: sec(3100) },
];
const invoices = [
  { job_id: 10, customer_name: "Jan Jansen", total_cents: 25000, invoice_number: "F-000001", issued_at: sec(4000), created_at: sec(3500) },
];
const credits = [{ job_id: 10, number: "C-000001", posted_at: sec(5000) }];

function fakeReaders() {
  return {
    enquiries: () => enquiries,
    notesFor: (entity, entityId) => notes[`${entity}:${entityId}`] ?? [],
    jobs: () => jobs,
    invoices: () => invoices,
    credits: () => credits,
  };
}

const jan = { name: "Jan Jansen", email: "jan@example.nl", phone: "0611111111" };

// ── 1. chronological order + full derivation for a privileged role ───────────────────
const ownerEvents = collectCustomerTimeline(fakeReaders(), jan, "owner");
assert.ok(ownerEvents.length >= 5, `owner sees the whole history (got ${ownerEvents.length})`);
for (let i = 1; i < ownerEvents.length; i++) {
  assert.ok(ownerEvents[i - 1].at <= ownerEvents[i].at, "events are sorted oldest → newest");
}
assert.equal(ownerEvents[0].kind, "enquiry", "earliest event is the inkoop enquiry (t=1000)");
const kinds = ownerEvents.map((e) => e.kind);
for (const k of ["enquiry", "appointment", "note", "job", "invoice", "credit_note"]) {
  assert.ok(kinds.includes(k), `all derived kinds present: ${k}`);
}
// reminder flag surfaces on the appointment summary (no fake timestamp exists)
const appt = ownerEvents.find((e) => e.kind === "appointment");
assert.ok(appt?.summary?.includes("Herinnering verstuurd"), "reminder send appears in the appointment summary");
// every event links back to an authoritative admin record
for (const e of ownerEvents) {
  assert.match(e.href, /^\/admin\/(crm|service)/, `${e.kind} href points at an existing admin page`);
  assert.match(e.titleKey, /^timeline\.event\./, "titleKey follows the timeline.* i18n convention");
  assert.equal(Number.isFinite(Date.parse(e.at)), true, "at is a valid ISO timestamp");
}

// ── 2. correct association: no cross-customer / cross-bike leakage ───────────────────
const piet = collectCustomerTimeline(fakeReaders(), { name: "Pietje Puls", email: "pief@example.nl" }, "owner");
assert.ok(piet.every((e) => !JSON.stringify(e).includes("Jan")), "Piet's timeline never contains Jan's records");
const bikeEvents = collectBikeTimeline(fakeReaders(), 5, "owner", { kenteken: "12-ABC-3" });
assert.ok(bikeEvents.some((e) => e.kind === "job"), "bike 5 timeline includes its workshop job");
assert.ok(bikeEvents.every((e) => !JSON.stringify(e).includes("Piet")), "no Piet records leak into bike 5's timeline");
// email-only identity matches the same customer (phone formatting differences are normalised)
const byEmail = collectCustomerTimeline(fakeReaders(), { email: "JAN@EXAMPLE.NL" }, "owner");
assert.ok(byEmail.some((e) => e.kind === "enquiry"), "case-insensitive email identity matches Jan's enquiry");
assert.ok(matchesIdentity({ name: "x", email: "a@b.c", phone: "12345678" }, { email: "A@B.C" }), "matchesIdentity is case-insensitive on e-mail");

// ── 3. restricted-field stripping for roles without rights ───────────────────────────
// Mechanic: holds appointments+jobs but NOT customers/invoices → contact details and money stripped.
const mechEvents = collectCustomerTimeline(fakeReaders(), jan, "mechanic");
assert.ok(mechEvents.some((e) => e.kind === "appointment"), "mechanic still sees the appointment (appointments area)");
const mechDump = JSON.stringify(mechEvents);
assert.ok(!mechDump.includes("jan@example") && !mechDump.includes("0611111111") && !mechDump.includes("06-11111111"), "no contact details reach a role without the customers right");
const mechAppt = mechEvents.find((e) => e.kind === "appointment");
assert.equal(mechAppt?.restricted, true, "stripped appointment is flagged restricted");
assert.ok(mechEvents.some((e) => e.kind === "invoice" && e.restricted === true && !JSON.stringify(e).includes("250")), "mechanic sees an invoice stub without amounts (jobs right)");
assert.ok(!JSON.stringify(mechEvents).includes("F-000001"), "document numbers are stripped too");
// Sales: no jobs area → workshop job events dropped entirely; invoices kept in full.
const salesEvents = collectCustomerTimeline(fakeReaders(), jan, "sales");
assert.ok(!salesEvents.some((e) => e.kind === "job"), "sales cannot open /admin/service → job events dropped");
assert.ok(salesEvents.some((e) => e.kind === "invoice" && e.restricted !== true), "sales keeps full invoice detail (invoices area)");
// Guest / unknown role: deny-by-default → nothing at all.
const guest = collectCustomerTimeline(fakeReaders(), jan, "guest");
assert.deepEqual(guest, [], "unknown roles see no timeline events whatsoever");
const anonBike = collectBikeTimeline(fakeReaders(), 5, null);
assert.deepEqual(anonBike, [], "null role derives nothing on the bike timeline");

// ── 4. empty-history case ────────────────────────────────────────────────────────────
const emptyReaders = { enquiries: () => [], notesFor: () => [], jobs: () => [], invoices: () => [], credits: () => [] };
assert.deepEqual(collectCustomerTimeline(emptyReaders, jan, "owner"), [], "no records → empty timeline");
assert.deepEqual(collectBikeTimeline(emptyReaders, 999, "owner"), [], "unknown bike → empty timeline");
assert.deepEqual(collectCustomerTimeline(fakeReaders(), {}, "owner"), [], "identity without any field matches nothing");

// ── 5. money formatting is neutral and exact ────────────────────────────────────────
assert.equal(formatAmount(25000), new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(250));
assert.match(formatAmount(-150), /[-−]/, "credits/negatives render with a minus sign");

// ── 6. every titleKey the module can emit exists in BOTH live admin dictionaries ─────
// (parsed straight from lib/admin-i18n.ts — the old /tmp/i18n-add-99.json staging file only
//  existed on the machine that prepared the merge; CI died with ENOENT on every run)
const i18n = loadAdminDicts();
const emitted = new Set();
for (const role of ["owner", "admin", "mechanic", "sales"]) {
  for (const e of [...collectCustomerTimeline(fakeReaders(), jan, role), ...collectBikeTimeline(fakeReaders(), 5, role, { kenteken: "12-ABC-3" })]) emitted.add(e.titleKey);
}
assert.ok(emitted.size >= 6, `all event kinds emit title keys (got ${emitted.size})`);
for (const key of emitted) {
  assert.ok(key in i18n.nl, `nl dictionary merge file has ${key}`);
  assert.ok(key in i18n.en, `en dictionary merge file has ${key}`);
}

// ── 7. identity conflict rules (issue #104): name alone never overrides stronger identifiers ──
assert.equal(
  matchesIdentity({ name: "Jan Jansen", email: "ander@example.nl", phone: null }, { name: "Jan Jansen", email: "jan@example.nl", phone: null }),
  false,
  "same name + conflicting e-mail must NOT match (two different people)",
);
assert.equal(
  matchesIdentity({ name: "Jan Jansen", email: null, phone: "06-9999-9999" }, { name: "Jan Jansen", email: null, phone: "0611111111" }),
  false,
  "same name + conflicting phone must NOT match",
);
assert.equal(
  matchesIdentity({ name: "Pietje Puls", email: null, phone: "0611111111" }, { name: "Jan Jansen", email: null, phone: "06-1111-1111" }),
  true,
  "a matching phone beats a differing name (same person, spelling variant)",
);
assert.equal(
  matchesIdentity({ name: "Jan Jansen", email: null, phone: null }, { name: "Jan Jansen", email: "jan@example.nl", phone: "0611111111" }),
  true,
  "rows without contact data (invoices/jobs) still match on name — no conflict possible",
);
// End-to-end: a same-name stranger with conflicting e-mail gets nothing on Jan's timeline.
const clashReaders = {
  enquiries: () => [{ source: "inkoop", id: 42, name: "Jan Jansen", phone: "06-9999-9999", email: "ander@example.nl", topic: "CLASH-1", received_at: sec(1100), status: "nieuw" }],
  notesFor: () => [], jobs: () => [], invoices: () => [], credits: () => [],
};
const clashEvents = collectCustomerTimeline(clashReaders, jan, "owner");
assert.ok(!clashEvents.some((e) => e.kind === "enquiry"), "same-name stranger with conflicting e-mail leaks no enquiry into Jan's timeline");

console.log("test-timeline: ALL GOOD");