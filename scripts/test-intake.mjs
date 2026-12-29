import "./ts-register.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "intake-"));
process.env.BASESTACK_DB_FILE = join(dir, "test.db");
const { db, upsertBike, listBikes, getServiceJob, setBikeHidden } =
  await import("../lib/db.ts");
const { productionYear, currentYear, photoError } = await import(
  "../lib/intake.ts"
);
const {
  registration,
  storeRegistration,
  readRegistration,
  rememberMake,
  makes,
} = await import("../lib/registration.ts");
const { saveOrder, intake } = await import("../lib/orders.ts");
const data = (o) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, String(v));
  return f;
};
try {
  const now = currentYear();
  assert.equal(productionYear(String(now)), now);
  assert.equal(productionYear("1900"), 1900);
  for (const year of [
    null,
    "",
    "1899",
    "28054",
    "2e3",
    "2001.4",
    "2000.0",
    String(now + 1),
  ])
    assert.equal(productionYear(year), null);
  const bike = {
    make: "Test Make",
    model: "Road",
    year: 2020,
    price_cents: 90000,
    mileage: 123,
  };
  for (const year of [28054, now + 1, 2001.4, 1899])
    assert.throws(
      () => upsertBike({ ...bike, year }),
      /invalid bike production year/,
    );
  assert.equal(rememberMake("  haRley davidson "), "Harley-Davidson");
  assert.equal(rememberMake("Test    Make"), "Test Make");
  assert(makes().includes("Test Make"));
  const record = (o, id) => {
    const entry = readRegistration(
      data({
        revision: registration(id ?? 0).revision,
        owner: "company",
        ...o,
      }),
      id,
      "owner",
    );
    const saved = upsertBike({
      ...bike,
      id,
      kenteken: entry.kenteken,
      frame_number: entry.frame_number,
    });
    storeRegistration(saved, entry, "owner");
    return saved;
  };
  for (const purpose of ["personal", "workshop", "stock"])
    assert.throws(() => record({ purpose }), /invalid/);
  const first = record({ purpose: "parts", publish: 1 }),
    second = record({ purpose: "parts" });
  assert.notEqual(first, second);
  assert.throws(() => record({ purpose: "parts", kenteken: "1" }), /invalid/);
  assert.throws(
    () => record({ purpose: "parts", kenteken: "ABCDEF", frame_number: "@!" }),
    /invalid/,
  );
  assert.throws(
    () => record({ purpose: "stock", publish: 1 }, first),
    /invalid/,
  );
  assert.throws(
    () => db.prepare("UPDATE bikes SET year=? WHERE id=?").run(28054, first),
    /invalid bike production year/,
  );
  assert.equal(listBikes({ scope: "public" }).length, 0);
  const listed = () => listBikes({ scope: "public" }).map((b) => b.id);
  record({ purpose: "stock", kenteken: "AB1234", publish: 1 }, first);
  assert.deepEqual(listed(), [first]);
  assert.throws(
    () => record({ purpose: "parts", kenteken: "AB-12-34" }),
    /duplicate/,
  );
  setBikeHidden(first, true);
  assert.deepEqual(listed(), []);
  setBikeHidden(first, false);
  assert.deepEqual(listed(), [first]);
  record({ purpose: "workshop", kenteken: "AB1234", publish: 1 }, first);
  assert.deepEqual(listed(), []);
  const direct = record({ purpose: "stock", kenteken: "CD1234", publish: 1 });
  record({ purpose: "stock", kenteken: "EF1234" });
  assert.deepEqual(listed(), [direct]);
  assert.throws(() => record({ purpose: "stock", imported: 1 }), /invalid/);
  const imported = record({
    purpose: "stock",
    imported: 1,
    frame_number: "TESTVIN",
    publish: 1,
  });
  assert(listed().includes(imported));
  const order = (fields, role = "owner") =>
    saveOrder.immediate(0, data(fields), [], "user", role);
  for (const role of ["mechanic", "owner"]) {
    const id = order(
      {
        order_type: "internal",
        customer_id: "NaN",
        order_customer: "irrelevant",
        bike_id: first,
        keys: 2,
        fuel: "½",
      },
      role,
    );
    assert.equal(getServiceJob(id).customer_name, "Motoschurink");
    assert.equal(intake(id).customer_id, null);
    assert.equal(intake(id).keys, 2);
  }
  const ext = order({
    order_type: "customer",
    bike_id: first,
    customer_id: "",
  });
  assert.equal(intake(ext).customer_id, null);
  assert.equal(intake(ext).internal, 0);
  assert.throws(
    () => order({ order_type: "customer", customer_id: "bogus" }),
    /customer/,
  );
  const photo = { name: "a.jpg", type: "image/jpeg", size: 61000 };
  assert.equal(photoError([photo], "en"), "");
  assert.match(photoError(Array(7).fill(photo), "en"), /6/);
  assert.match(photoError([{ ...photo, size: 27000000 }], "en"), /25 MB/);
  assert.match(
    photoError(Array(2).fill({ ...photo, size: 24000000 }), "en"),
    /45 MB/,
  );
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  console.log(
    "Intake years, manufacturers, dismantling, publication, photos and both work order types passed",
  );
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
