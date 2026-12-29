import "./ts-register.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = mkdtempSync(join(tmpdir(), "customers-test-"));
process.env.BASESTACK_DB_FILE = join(root, "customers.db");
const { db } = await import("../lib/db.ts");
const { customers, customer, saveCustomer, setArchived, billing } =
  await import("../lib/customers.ts");
const { limits, matches } = await import("../lib/customer-fields.ts");
function save(fields, id = 0, revision = 0) {
  const data = new FormData();
  for (const key in limits) data.set(key, fields[key] ?? "");
  if (fields.confirm) data.set("confirm", fields.confirm);
  return saveCustomer.immediate("tester", id, revision, data);
}
try {
  assert.equal(save({}).error, "missing");
  assert.equal(save({ last_name: "A", email: "no-at" }).error, "invalid");
  assert.equal(
    save({ last_name: "A", notes: "a".repeat(4001) }).error,
    "invalid",
  );
  const input = {
    first_name: "Renée",
    last_name: "de Vries",
    city: "Groningen",
    postcode: "1234 AB",
    street: "Test",
    house_number: "23",
    addition: "B",
    phone: "06 1234 5678",
    email: "Test@example.org",
    notes: "internal only",
  };
  const a = save(input);
  assert.equal(customers().length, 1);
  for (const q of ["renee de", "GRON", "06123", "test@example"])
    assert(matches(customers()[0], q));
  assert.equal(billing(a.id).addition, "B");
  assert.equal(billing(a.id).notes, undefined);
  assert.equal(customers()[0].notes, undefined);
  assert.equal(customer(a.id).notes, "internal only");
  const hit = save({ company: "Other", phone: "+31 6 1234 5678" });
  assert.equal(hit.error, "duplicate");
  assert.equal(
    save({ company: "Other", email: "test@EXAMPLE.ORG" }).error,
    "duplicate",
  );
  assert.equal(
    save({ first_name: "Renee", last_name: "de Vries" }).error,
    "duplicate",
  );
  assert.equal(save({ ...input, city: "Assen" }, a.id, 1).id, a.id);
  assert.equal(save(input, a.id, 1).error, "stale");
  assert.equal(customer(a.id).city, "Assen");
  assert.equal(setArchived.immediate("tester", a.id, 1, true), false);
  assert.equal(setArchived.immediate("tester", a.id, 2, true), true);
  assert.equal(customers().length, 0);
  assert.equal(customers(true).length, 1);
  assert.equal(billing(a.id), undefined);
  assert.equal(save(input, a.id, 3).error, "stale");
  const b = { company: "Other", phone: "+31 6 1234 5678", confirm: hit.token };
  const changed = save(b);
  assert.equal(changed.error, "duplicate");
  assert.equal(changed.matches[0].archived, 1);
  assert.ok(save({ ...b, confirm: changed.token }).id);
  assert.equal(setArchived.immediate("tester", a.id, 3, false), true);
  assert.equal(customers().length, 2);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM audit_log WHERE action LIKE 'customer.%'",
      )
      .get().n,
    5,
  );
  console.log(
    "Customer directory, search, archive, conflict and duplicate checks passed",
  );
} finally {
  db.close();
  rmSync(root, { recursive: true, force: true });
}
