import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { available, localTime, fits, bounds } from "../lib/slots.mjs";
import { deliver } from "./appointment-mail.mjs";

const now = localTime("2026-03-27T09:00");
const config = { days: 2, lead: 60, exceptions: {}, capacity: 1 };
const week = Array(7).fill("09:00 – 12:00");
const type = { minutes: 45, buffer: 15 };
const today = "2026-03-27";
const slots = (date, rows = []) =>
  available(date, type, config, week, rows, now);
assert.deepEqual(slots(today), ["10:00", "10:15", "10:30", "10:45", "11:00"]);
assert.deepEqual(slots(today, [{ preferred_date: today + "T10:00" }]), [
  "11:00",
]);
assert.deepEqual(
  slots(today, [{ preferred_date: today + "T10:00", state: "geannuleerd" }]),
  slots(today),
);
assert.equal(
  fits(
    0,
    100,
    [
      [0, 50],
      [50, 100],
    ],
    2,
  ),
  true,
);
assert.equal(
  fits(
    0,
    100,
    [
      [0, 51],
      [50, 100],
    ],
    2,
  ),
  false,
);
assert.equal(slots("2026-03-29").length, 9);
assert.deepEqual(slots("2026-03-30"), []);
config.exceptions[today] = "gesloten";
assert.deepEqual(slots(today), []);
config.exceptions[today] = "10:00-11:00";
assert.deepEqual(slots(today), ["10:00"]);
assert.equal(localTime("2026-03-29T02:30"), null);
assert.equal(localTime("2026-10-25T02:30"), null);
assert.equal(localTime("2026-02-30T12:00"), null);
assert.equal(bounds(1, Date.parse("2026-06-30T22:30Z")).min, "2026-07-01");
config.exceptions["2026-03-29"] = "01:00-04:00";
assert.deepEqual(slots("2026-03-29"), ["03:00"]);
const db = new Database(":memory:");
db.exec(
  "CREATE TABLE appointments(id,email,service,preferred_date,state,confirmation_sent,reminder_sent); INSERT INTO appointments VALUES(1,'x@example.invalid','Test','2026-03-29T10:00','bevestigd',NULL,NULL)",
);
const events = [];
for (const hour of [0, 1, 25, 26])
  await deliver(db, (m) => events.push(m.event), now + hour * 3600000);
assert.deepEqual(events, ["confirmation", "reminder"]);
if (process.env.BASE) {
  for (const method of ["GET", "POST"]) {
    const res = await fetch(process.env.BASE + "/admin/afspraken", {
      method,
      redirect: "manual",
    });
    assert.ok([307, 308].includes(res.status));
    assert.match(res.headers.get("location"), /admin\/login/);
  }
}
console.log("Scheduling, DST, capacity, notifications and admin access passed");
