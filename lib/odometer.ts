import { db } from "./db";
import { km, type Reading } from "./mileage";

export class MileageError extends Error {}
export function readings(id: number) {
  return db
    .prepare("SELECT * FROM odometer WHERE bike_id=? ORDER BY id DESC")
    .all(id) as Reading[];
}
export function latest(id: number) {
  return db
    .prepare("SELECT * FROM odometer WHERE bike_id=? ORDER BY id DESC LIMIT 1")
    .get(id) as Reading | undefined;
}
// Append only on a confirmed change. The public bike row always stores whole km.
export function recordMileage(
  bike: number,
  job: number | null,
  amount: number,
  unit: string,
  form: FormData,
  actor: string,
  registration = false,
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount > 9999999 ||
    !["km", "mi"].includes(unit)
  )
    throw new MileageError("invalid");
  const prior = latest(bike);
  const next = km(amount, unit);
  const reason = String(form.get("reading_reason") ?? "")
    .trim()
    .slice(0, 300);
  if (prior && next < prior.km && !reason) throw new MileageError("lower");
  if (!job && prior?.unit === unit && amount === prior.reading) return;
  db.prepare(
    "INSERT INTO odometer(bike_id,job_id,reading,unit,km,source,reason,actor) VALUES (?,?,?,?,?,?,?,?)",
  ).run(
    bike,
    job,
    amount,
    unit,
    next,
    job ? "intake" : registration ? "registration" : "manual",
    reason,
    actor,
  );
  db.prepare("UPDATE bikes SET mileage=? WHERE id=?").run(next, bike);
}
