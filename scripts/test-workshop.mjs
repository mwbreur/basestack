import "./ts-register.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "workshop-"));
process.env.BASESTACK_DB_FILE = join(dir, "test.db");
const {
  db,
  upsertBike,
  getBike,
  listBikes,
  getServiceJob,
  saveInvoice,
  setBikeHidden,
} = await import("../lib/db.ts");
const { readRegistration, storeRegistration, archiveBike, registration } =
  await import("../lib/registration.ts");
const { saveCustomer } = await import("../lib/customers.ts");
const { saveOrder, intake, history } = await import("../lib/orders.ts");
const { showroomState, updateWorkStatus, returnToShowroom } = await import(
  "../lib/showroom.ts"
);
const { limits } = await import("../lib/customer-fields.ts");
const form = (obj) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) f.set(k, String(v));
  return f;
};
try {
  const contact = Object.fromEntries(Object.keys(limits).map((k) => [k, ""]));
  const id = saveCustomer.immediate(
    "owner",
    0,
    0,
    form({ ...contact, company: "Customer" }),
  ).id;
  const record = {
    owner: "customer",
    purpose: "workshop",
    customer_id: id,
    kenteken: "12ab34",
  };
  const register = db.transaction((data, id) => {
    const input = readRegistration(form(data), id, "owner");
    const saved = upsertBike({
      id,
      make: "Demo",
      model: "Workshop",
      year: 2024,
      price_cents: 50000,
      mileage: 123,
      kenteken: input.kenteken,
      frame_number: input.frame_number,
    });
    storeRegistration(saved, input, "owner");
    return saved;
  });
  assert.throws(
    () => register.immediate({ ...record, kenteken: "" }),
    /invalid/,
  );
  assert.throws(
    () => register.immediate({ ...record, purpose: "stock" }),
    /bad/,
  );
  const bike = register.immediate({ ...record, publish: 1 });
  assert.throws(
    () => register.immediate({ ...record, kenteken: "12-AB-34" }),
    /duplicate/,
  );
  setBikeHidden(bike, false);
  assert.equal(getBike("demo-workshop-2024"), undefined);
  const other = register.immediate({
    owner: "company",
    purpose: "stock",
    imported: 1,
    frame_number: "abcd123",
    publish: 1,
  });
  assert.equal(listBikes({ scope: "public" }).length, 1);
  assert.equal(listBikes({ scope: "public" })[0].frame_number, "");
  assert.throws(
    () =>
      register.immediate({
        ...record,
        kenteken: "",
        imported: 1,
        frame_number: "ABCD123",
      }),
    /duplicate/,
  );
  const input = {
    bike_id: bike,
    customer_id: id,
    order_type: "customer",
    reading: "54",
    keys: "2",
    unit: "mi",
  };
  const job = saveOrder.immediate(0, form(input), [], "owner", "owner");
  assert.equal(intake(job).reading, 54);
  assert.equal(getServiceJob(job).bike_id, bike);
  assert.throws(
    () => saveOrder.immediate(job, form(input), [], "owner", "owner"),
    /revision/,
  );
  assert.throws(
    () => saveOrder.immediate(0, form(input), [], "mechanic", "mechanic"),
    /permission/,
  );
  assert.throws(() =>
    saveOrder.immediate(
      0,
      form({ ...input, keys: "-1" }),
      [],
      "owner",
      "owner",
    ),
  );
  assert.equal(history(id).length, 1);
  updateWorkStatus.immediate(job, "Gereed", "owner");
  const privateState = showroomState(bike, job);
  assert.equal(privateState.reason, "ownership");
  assert.equal(
    returnToShowroom.immediate(bike, job, privateState.stamp, "owner"),
    false,
  );
  assert.equal(registration(bike).purpose, "workshop");
  assert.equal(showroomState(other, job), null);
  saveInvoice(job, { customer_name: "Customer" });
  assert.throws(
    () =>
      saveOrder.immediate(
        job,
        form({ ...input, order_type: "internal", revision: 1 }),
        [],
        "owner",
        "owner",
      ),
    /draft/,
  );
  register.immediate(
    { ...record, owner: "company", revision: 1, purpose: "stock", publish: 1 },
    bike,
  );
  assert.equal(history(id).length, 1);
  assert.equal(registration(bike).customer_id, null);
  assert.equal(listBikes({ scope: "public" }).length, 1);
  const internal = saveOrder.immediate(
    0,
    form({ order_type: "internal", bike_id: other }),
    [],
    "owner",
    "owner",
  );
  assert.equal(intake(internal).internal, 1);
  archiveBike.immediate(other, "owner", true);
  archiveBike.immediate(other, "owner", false);
  assert.equal(listBikes({ scope: "public" }).length, 0);
  const own = register.immediate({
    owner: "company",
    purpose: "workshop",
    kenteken: "98AB76",
  });
  const create = () =>
    saveOrder.immediate(
      0,
      form({ order_type: "internal", bike_id: own }),
      [],
      "owner",
      "owner",
    );
  const a = create(),
    b = create();
  updateWorkStatus.immediate(a, "Gereed", "owner");
  assert.equal(showroomState(own, a).reason, "busy");
  assert.equal(registration(own).purpose, "workshop");
  updateWorkStatus.immediate(b, "Gereed", "owner");
  assert.equal(registration(own).purpose, "stock");
  assert.ok(listBikes({ scope: "stock" }).some((v) => v.id === own));
  assert.equal(listBikes({ scope: "public" }).length, 0);
  const old = showroomState(own).stamp;
  updateWorkStatus.immediate(b, "Afgehaald", "owner");
  assert.equal(returnToShowroom.immediate(own, b, old, "owner"), false);
  const publish = () =>
    returnToShowroom.immediate(own, b, showroomState(own).stamp, "owner");
  db.prepare("UPDATE bikes SET status='sold' WHERE id=?").run(own);
  assert.equal(publish(), false);
  db.prepare("UPDATE bikes SET status='reserved',price_cents=0 WHERE id=?").run(
    own,
  );
  assert.equal(publish(), false);
  db.prepare("UPDATE bikes SET price_cents=50000 WHERE id=?").run(own);
  assert.equal(publish(), true);
  assert.equal(showroomState(own).reason, "live");
  assert.equal(listBikes({ scope: "public" })[0].status, "available");
  assert.equal(getServiceJob(b).bike_id, own);
  assert.equal(publish(), false);
  console.log(
    "Workshop identity, archive, privacy, customer history and intake passed",
  );
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
