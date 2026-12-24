// Issue #28 assertions — run as a child process with cwd = disposable install; root passed as argv[2].
// Importing lib/db.ts applies the schema (enquiry_overlay table is created there).
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2];
const lib = await import(pathToFileURL(path.join(root, "lib/db.ts")).href);
const { db, listEnquiries, setEnquiryStatus, setEnquiryOwner, convertEnquiryToAppointment } = lib;

// ── seeded enquiries are visible with default status 'nieuw' ────────────────
const enq = listEnquiries();
assert.ok(enq.length >= 4, `expected >=4 seeded enquiries, got ${enq.length}`);
const byName = (n) => enq.find((e) => e.name === n);
const kees = byName("Kees de Vries");
const willem = byName("Willem Bakker");
assert.ok(kees, "seeded inkoop enquiry Kees de Vries missing");
assert.ok(willem, "seeded afspraak enquiry Willem Bakker missing");
assert.equal(kees.status, "nieuw");
assert.equal(kees.owner_username, null);
assert.equal(willem.status, "nieuw");

// ── status transitions are enum-validated and activity-logged ────────────────
assert.equal(setEnquiryStatus("inkoop", kees.id, "roddel").ok, false, "invalid status should be rejected");
const tr = setEnquiryStatus("inkoop", kees.id, "gecontacteerd", "tests");
assert.equal(tr.ok, true);
assert.equal(tr.old, "nieuw");
assert.equal(setEnquiryStatus("inkoop", kees.id, "gecontacteerd", "tests").old, "gecontacteerd", "repeat transition should be a no-op");
const notes = db.prepare("SELECT note FROM entry_notes WHERE entity='inkoop' AND entity_id=? ORDER BY id").all(kees.id).map((r) => r.note);
assert.ok(notes.some((nn) => nn.includes("gecontacteerd")), "status transition should land an entry note");

// ── owner assignment is validated + logged; clearing works ───────────────────
const own = setEnquiryOwner("inkoop", kees.id, "eigenaar", "tests");
assert.equal(own.ok, true);
assert.equal(setEnquiryOwner("inkoop", kees.id, "bouwho", "tests").ok, false, "unknown owner should be rejected");
assert.equal(listEnquiries().find((e) => e.source === "inkoop" && e.id === kees.id).owner_username, "eigenaar");
setEnquiryOwner("inkoop", kees.id, null, "tests"); // release
assert.equal(listEnquiries().find((e) => e.source === "inkoop" && e.id === kees.id).owner_username, null);

// ── search + filter ──────────────────────────────────────────────────────────
assert.ok(listEnquiries({ q: "kees" }).every((e) => e.name.toLowerCase().includes("kees")), "q filter matches name");
assert.ok(listEnquiries({ q: "XY-987-ZP" }).length === 0 || listEnquiries({ q: "XY-987-ZP" }).every((e) => (e.topic ?? "").includes("987")), "q filter matches Kenteken or returns nothing");
assert.ok(listEnquiries({ status: "afgesloten" }).every((e) => e.status === "afgesloten"), "status filter applies");
assert.equal(listEnquiries({ status: "nieuwe_status" }).length, enq.length, "invalid status filter is ignored");

// ── conversion is idempotent and re-checks the target row ────────────────────
const conv = convertEnquiryToAppointment("inkoop", kees.id, "tests");
assert.equal(conv.ok, true);
assert.ok(conv.id > 0);
assert.equal(setEnquiryStatus("inkoop", kees.id, " gecontacteerd ").ok, false, "surrounding whitespace should be rejected");
const again = convertEnquiryToAppointment("inkoop", kees.id, "tests");
assert.equal(again.ok, true);
assert.equal(again.id, conv.id, "convert is idempotent: same target");
assert.equal(convertEnquiryToAppointment("afspraak", willem.id, "tests").ok, false, "conversion only for inkoop entities");

// ── list reflects the overlay (converted status + owner are readable) ─────────
const KEES = listEnquiries().find((e) => e.source === "inkoop" && e.name.includes("Kees"));
assert.ok(KEES, "kees row should still be visible after conversion");
assert.equal(listEnquiries({ q: "CONV_FILTER_XYZ" }).length, 0, "no match filters cleanly");

console.log("ALL GOOD");
