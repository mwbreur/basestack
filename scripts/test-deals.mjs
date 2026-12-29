import "./ts-register.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "deals-"));
process.env.BASESTACK_DB_FILE = join(dir, "test.db");
try {
  const { db, upsertBike, addCatalogItem, addPartToJob } = await import(
    "../lib/db.ts"
  );
  const { readRegistration, storeRegistration } = await import(
    "../lib/registration.ts"
  );
  const { saveCustomer } = await import("../lib/customers.ts");
  const { limits } = await import("../lib/customer-fields.ts");
  const { saveOrder } = await import("../lib/orders.ts");
  const form = (obj) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(obj)) f.set(k, String(v));
    return f;
  };
  const makeCustomer = (company) =>
    saveCustomer.immediate(
      "owner",
      0,
      0,
      form({
        ...Object.fromEntries(Object.keys(limits).map((k) => [k, ""])),
        company,
      }),
    ).id;
  const c = makeCustomer("Private Workshop");
  const buyer = makeCustomer("Next Rider");
  const input = readRegistration(
    form({
      owner: "customer",
      purpose: "workshop",
      customer_id: c,
      kenteken: "12-AB-34",
    }),
    undefined,
    "owner",
  );
  const id = upsertBike({
    make: "Demo",
    model: "Road",
    year: 2025,
    mileage: 1000,
    price_cents: 0,
    kenteken: "12-AB-34",
  });
  storeRegistration(id, input, "owner");
  const order = saveOrder.immediate(
    0,
    form({
      bike_id: id,
      customer_id: c,
      order_type: "customer",
      reading: 1000,
      unit: "km",
    }),
    [],
    "owner",
    "owner",
  );
  addCatalogItem("Demo Oil", 3500, {
    stockQty: 6,
    buyPriceCents: 1000,
    buyVatIncl: true,
  });
  const part = db
    .prepare("SELECT id FROM parts_catalog WHERE name='Demo Oil'")
    .get().id;
  addPartToJob(order, part, 2);

  const { preview, transfer, deals, today } = await import("../lib/deals.ts");
  const { registration } = await import("../lib/registration.ts");
  const {
    getBikeCosts,
    replaceBikeCosts,
    getBikePurchasePrice,
    listBikes,
    saveInvoice,
    settled,
    setBikeHidden,
    receiveBikePart,
    bikeCostVersion,
  } = await import("../lib/db.ts");
  const { updateWorkStatus } = await import("../lib/showroom.ts");
  const { budget } = await import("../lib/costs.ts");
  const stock = () =>
    db.prepare("SELECT stock_qty FROM parts_catalog WHERE id=?").get(part)
      .stock_qty;
  const change = (f, role = "owner") =>
    transfer.immediate(
      id,
      form({ stamp: preview(id).model.stamp, day: today(), ...f }),
      "tester",
      role,
    );
  const line = preview(id).model.orders[0].items[0].id;
  const buy = {
    kind: "trade",
    destination: "stock",
    amount: "1500,50",
    ["job_" + order]: "cancel",
    ["line_" + line]: "stock",
    ["unit_" + line]: "10",
  };
  const sale = { kind: "sale", amount: "4000", customer_id: buyer };
  assert.throws(() => change(buy, "mechanic"), /permission/);
  assert.throws(() => change(buy, "sales"), /decision/);
  assert.throws(() => change({ ...buy, day: "2025-02-29" }), /day/);
  assert.throws(() => change({ ...buy, ["line_" + line]: "" }), /decision/);
  assert.throws(() => change({ ...buy, ["job_" + order]: "" }), /decision/);
  assert.throws(() => change({ ...buy, amount: "-1" }), /amount/);
  db.prepare("UPDATE parts_catalog SET stock_qty=1 WHERE id=?").run(part);
  assert.throws(() => change(buy), /stockShortage/);
  assert.equal(deals(id).length, 0);
  assert.equal(preview(id).model.orders.length, 1);
  assert.equal(stock(), 1);
  assert.equal(registration(id).customer_id, c);
  db.prepare("UPDATE parts_catalog SET stock_qty=6 WHERE id=?").run(part);
  const old = preview(id).model.stamp;
  change(buy);
  assert.throws(() => change({ ...buy, stamp: old }), /stale/);
  assert.equal(stock(), 4);
  assert(settled(order));
  assert.equal(getBikePurchasePrice(id), 150050);
  assert.equal(registration(id).owner, "company");
  assert.equal(listBikes({ scope: "public" }).length, 0);
  assert.equal(listBikes({ scope: "stock" }).length, 1);
  assert.equal(deals(id)[0].customer_id, c);
  assert.equal(preview(id).model.expenses, 2000);
  const internal = JSON.parse(deals(id)[0].snapshot).follow;
  assert.throws(() => change(sale), /pending/);
  assert.throws(
    () => updateWorkStatus.immediate(order, "Gereed", "owner"),
    /locked/,
  );
  updateWorkStatus.immediate(internal, "Gereed", "owner");
  replaceBikeCosts(
    id,
    [{ partId: part, description: "Oil", cents: 1000, qty: 1, pending: 1 }],
    "owner",
    true,
  );
  assert.throws(() => change(sale), /pending/);
  assert(
    receiveBikePart.immediate(
      id,
      0,
      bikeCostVersion(getBikeCosts(id)),
      "owner",
    ),
  );
  assert.equal(stock(), 4);
  db.prepare("UPDATE bikes SET price_cents=440000 WHERE id=?").run(id);
  setBikeHidden(id, false);
  assert.equal(listBikes({ scope: "public" }).length, 1);
  assert.throws(() => change({ ...sale, customer_id: 999 }), /buyer/);
  change(sale);
  assert.equal(deals(id)[0].margin, 246950);
  assert.equal(deals(id)[0].expenses, 3000);
  assert.equal(listBikes({ scope: "public" }).length, 0);
  assert.equal(listBikes({ scope: "stock" }).length, 0);
  assert.equal(registration(id).customer_id, buyer);
  assert.equal(preview(id).model.expenses, 0);
  assert.equal(budget(id).orders.length, 0);
  assert.equal(stock(), 4);
  assert.throws(
    () => updateWorkStatus.immediate(internal, "Geannuleerd", "owner"),
    /locked/,
  );
  assert.throws(
    () => replaceBikeCosts(id, [], "owner", true, undefined, internal),
    /staleCosts/,
  );
  const second = saveOrder.immediate(
    0,
    form({ bike_id: id, order_type: "customer", customer_id: buyer }),
    [],
    "owner",
    "owner",
  );
  saveInvoice(second, { customer_name: "Customer B" });
  const again = {
    kind: "purchase",
    amount: "500",
    destination: "parts",
    ["job_" + second]: "cancel",
  };
  assert.throws(() => change(again), /decision/);
  change({ ...again, ["job_" + second]: "keep" });
  assert.equal(registration(id).purpose, "parts");
  assert.equal(listBikes({ scope: "stock" }).length, 0);
  assert.equal(preview(id).model.expenses, 0);
  change({ kind: "sale", amount: "499.99" });
  assert.deepEqual(
    deals(id).map((v) => v.margin),
    [-1, null, 246950, null],
  );
  assert.equal(registration(id).owner, "unknown");
  assert.equal(
    db.prepare("SELECT count(*) n FROM bike_owners WHERE bike_id=?").get(id).n,
    5,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM bike_owners WHERE bike_id=? AND ended IS NULL",
      )
      .get(id).n,
    1,
  );
  assert.equal(
    db.prepare("SELECT customer_id FROM work_links WHERE job_id=?").get(order)
      .customer_id,
    c,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM invoices WHERE job_id=?").get(second).n,
    1,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM odometer WHERE bike_id=?").get(id).n,
    1,
  );
  const unfinished = saveOrder.immediate(
    0,
    form({ bike_id: id, order_type: "internal" }),
    [],
    "owner",
    "owner",
  );
  const finalBuy = {
    kind: "purchase",
    amount: 800,
    destination: "personal",
    ["job_" + second]: "finish",
  };
  assert.throws(() => change(finalBuy), /decision/);
  change({ ...finalBuy, ["retain_" + unfinished]: 1 });
  assert.equal(registration(id).purpose, "personal");
  assert.deepEqual(preview(id).model.open, [unfinished]);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  db.close();
  console.log(
    "Acquisition, stock rollback, servicing, sale, repeat ownership, invoices and margin checks passed.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
