import "./ts-register.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "workshop-costs-"));
process.env.BASESTACK_DB_FILE = join(dir, "test.db");
const {
  db,
  upsertBike,
  addCatalogItem,
  receiveBikePart,
  getBikeCosts,
  bikeCostVersion,
  getServiceJob,
} = await import("../lib/db.ts");
const { budget, saveExpenses, hours } = await import("../lib/costs.ts");
const { totals, sum } = await import("../lib/cost-math.ts");
const { saveOrder } = await import("../lib/orders.ts");
const { recordMileage, readings } = await import("../lib/odometer.ts");
const { updateWorkStatus } = await import("../lib/showroom.ts");
const data = (obj) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) f.set(k, String(v));
  return f;
};
try {
  const bike = upsertBike({
    make: "Demo",
    model: "Hours",
    year: 2024,
    price_cents: 500000,
    mileage: 1000,
  });
  recordMileage(bike, null, 1000, "km", data({}), "owner", true);
  const job = (fields, id = 0) =>
    saveOrder.immediate(
      id,
      data({ bike_id: bike, order_type: "internal", unit: "km", ...fields }),
      [],
      "owner",
      "owner",
    );
  assert.throws(() => job({ reading: 900 }), /lower/);
  assert.equal(db.prepare("SELECT count(*) n FROM service_jobs").get().n, 0);
  const order = job({ reading: 1000, unit: "mi" });
  assert.equal(readings(bike)[0].km, 1609);
  job({ revision: 1, reading: 1000, unit: "mi" }, order);
  assert.equal(readings(bike).length, 2);
  assert.throws(() => job({ revision: 2, reading: 1000 }, order), /lower/);
  job({ revision: 2, reading: 1000, reading_reason: "New meter" }, order);
  assert.equal(readings(bike)[0].reason, "New meter");
  assert.equal(readings(bike).length, 3);
  assert.equal(
    db.prepare("SELECT mileage FROM bikes WHERE id=?").get(bike).mileage,
    1000,
  );
  addCatalogItem("Oil", 2000, { stockQty: 6, buyPriceCents: 1000 });
  const part = db
    .prepare("SELECT id FROM parts_catalog WHERE name='Oil'")
    .get().id;
  const stock = () =>
    db.prepare("SELECT stock_qty FROM parts_catalog WHERE id=?").get(part)
      .stock_qty;
  function form(id, qty = 1, charge = false, supplier = false) {
    const f = data({
      costs_present: 1,
      budget_version: budget(bike, id).version,
      cost_version: bikeCostVersion(getBikeCosts(bike, id)),
      time_description: "Repair",
      hours: "3.50",
      hour_rate: "35",
      deduct_time: Number(charge),
    });
    if (qty)
      for (const [k, v] of Object.entries({
        description: "Oil",
        part_id: part,
        qty,
        amount: "12.10",
        source: supplier ? "supplier" : "stock",
      }))
        f.set("cost_" + k, String(v));
    return f;
  }
  const save = (id, f) => saveExpenses.immediate(bike, id, f, "owner");
  const overall = () =>
    totals(getBikeCosts(bike), hours(bike), budget(bike).orders);
  const stale = form(0);
  save(order, form(order, 2));
  assert.equal(stock(), 4);
  assert.throws(() => save(0, stale), /staleCosts/);
  save(order, form(order, 2));
  assert.equal(stock(), 4);
  assert.deepEqual(overall(), { time: 350, parts: 2420, other: 0, labour: 0 });
  assert.throws(() => save(order, form(order, 7)), /stockShortage/);
  assert.throws(
    () => job({ revision: 3, order_type: "customer", reading: 1000 }, order),
    /locked/,
  );
  save(order, form(order, 1, true));
  assert.equal(stock(), 5);
  assert.equal(overall().labour, 12250);
  save(0, form(0, 1));
  assert.equal(stock(), 4);
  assert.equal(sum(overall()), 14670);
  const customer = job({ order_type: "customer" });
  assert.throws(() => save(customer, form(customer)), /staleCosts/);
  const status = (s) => updateWorkStatus.immediate(order, s, "owner");
  status("Geannuleerd");
  status("Geannuleerd");
  assert.equal(stock(), 5);
  assert.equal(overall().time, 350);
  assert.equal(sum(overall()), 1210);
  assert.throws(() => save(order, form(order)), /staleCosts/);
  save(0, form(0, 6));
  assert.throws(() => status("In behandeling"), /stockShortage/);
  assert.equal(stock(), 0);
  assert.equal(
    getServiceJob(order).status,
    db.prepare("SELECT id FROM job_statuses WHERE name='Geannuleerd'").get().id,
  );
  save(0, form(0, 0));
  status("In behandeling");
  assert.equal(stock(), 5);
  save(order, form(order, 3, true, true));
  assert.equal(stock(), 6);
  const version = bikeCostVersion(getBikeCosts(bike, order));
  const receive = () =>
    receiveBikePart.immediate(bike, 0, version, "owner", order);
  assert(receive());
  assert(!receive());
  assert.equal(stock(), 6);
  assert.equal(sum(overall()), 15880);
  save(order, form(order, 0));
  assert.equal(stock(), 9);
  const unlinked = job({ bike_id: "", reading: 900 });
  assert.throws(() => job({ revision: 1, reading: 900 }, unlinked), /lower/);
  job({ revision: 1, reading: 900, reading_reason: "Old meter" }, unlinked);
  assert.equal(readings(bike)[0].job_id, unlinked);
  assert.throws(
    () => job({ bike_id: "", revision: 2, reading: 900 }, unlinked),
    /locked/,
  );
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  console.log(
    "Mileage, labour, profit, allocation, reversal, stale edit and supplier tests passed",
  );
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
