import { createHash } from "node:crypto";
import {
  db,
  logAudit,
  BikeCostError,
  type BikeCost,
  replaceBikeCosts,
  getBikeCosts,
  moveParts,
  checkInternal,
} from "./db";
import { type TimeLine, type OrderTotal, totals, sum } from "./cost-math";
import { registration } from "./registration";

export function hours(id: number, job = 0) {
  return db
    .prepare(
      "SELECT description,hundredths,rate,deduct FROM bike_time WHERE bike_id=? AND job_id=? ORDER BY position",
    )
    .all(id, job) as TimeLine[];
}
export function voided(job: number) {
  return !!db.prepare("SELECT 1 FROM void_work WHERE job_id=?").get(job);
}
export function hasExpenses(job: number) {
  return !!db
    .prepare(
      "SELECT 1 FROM work_costs WHERE job_id=? UNION ALL SELECT 1 FROM bike_time WHERE job_id=? LIMIT 1",
    )
    .get(job, job);
}
export function internalOrders(id: number): OrderTotal[] {
  const ids = db
    .prepare(
      `SELECT j.id FROM service_jobs j JOIN work_links w ON w.job_id=j.id
 WHERE j.bike_id=? AND w.internal=1 AND NOT EXISTS(SELECT 1 FROM settled_jobs WHERE job_id=j.id) AND NOT EXISTS(SELECT 1 FROM void_work WHERE job_id=j.id) ORDER BY j.id`,
    )
    .pluck()
    .all(id) as number[];
  return ids.map((job) => ({
    job,
    ...totals(getBikeCosts(id, job), hours(id, job)),
  }));
}
export function budget(id: number, job = 0) {
  const time = hours(id, job);
  const orders = job ? [] : internalOrders(id);
  const version = createHash("sha256")
    .update(JSON.stringify([time, orders]))
    .digest("hex");
  return { time, orders, version };
}
export function invalid(): never {
  throw new BikeCostError("invalidCost");
}
export function readLines(data: FormData): BikeCost[] {
  const values = (key: string) =>
    data.getAll("cost_" + key).map((v) => String(v).trim());
  const [names, amounts, ids, sources, quantities] = [
    "description",
    "amount",
    "part_id",
    "source",
    "qty",
  ].map(values);
  if (
    [names, ids, sources, quantities].some(
      (list) => list.length !== amounts.length,
    )
  )
    invalid();
  const lines: BikeCost[] = [];
  amounts.forEach((v, i) => {
    const description = names[i],
      raw = v.replace(",", "."),
      qty = Number(quantities[i]);
    const partId = ids[i] ? Number(ids[i]) : null;
    if (!description && !raw && partId === null) return;
    if (
      partId !== null &&
      (!Number.isSafeInteger(partId) || partId < 1 || !description)
    )
      invalid();
    if (
      !Number.isSafeInteger(qty) ||
      qty < 1 ||
      qty > 999999 ||
      description.length > 160 ||
      !/^\d+(?:\.\d{1,2})?$/.test(raw) ||
      Number(raw) > 5000000
    )
      invalid();
    if (
      !["supplier", "stock"].includes(sources[i]) ||
      (!partId && sources[i] === "supplier")
    )
      invalid();
    lines.push({
      description,
      partId,
      qty,
      cents: Math.round(Number(raw) * 100),
      pending: Number(sources[i] === "supplier"),
    });
  });
  return lines;
}
export function parseTime(data: FormData) {
  const names = data.getAll("time_description"),
    values = data.getAll("hours"),
    rates = data.getAll("hour_rate"),
    deduct = data.getAll("deduct_time");
  if ([names, rates, deduct].some((a) => a.length !== values.length)) invalid();
  return values.map((v, i) => {
    const description = String(names[i]).trim();
    const amount = String(v).replace(",", "."),
      rate = String(rates[i] || 0).replace(",", ".");
    if (
      !description ||
      description.length > 160 ||
      ![amount, rate].every((n) => /^\d{1,5}(\.\d{1,2})?$/.test(n)) ||
      Number(amount) <= 0 ||
      !["0", "1"].includes(String(deduct[i]))
    )
      invalid();
    return {
      description,
      hundredths: Math.round(Number(amount) * 100),
      rate: Math.round(Number(rate) * 100),
      deduct: Number(deduct[i]),
    };
  });
}
export const saveExpenses = db.transaction(
  (id: number, job: number, data: FormData, actor: string) => {
    if (!data.has("costs_present")) invalid();
    if (job) {
      checkInternal(id, job);
      const r = registration(id);
      if (r.archived || r.owner !== "company")
        throw new BikeCostError("staleCosts");
    }
    const previous = budget(id, job);
    if (data.get("budget_version") !== previous.version)
      throw new BikeCostError("staleCosts");
    const time = parseTime(data),
      rows = readLines(data);
    const total = sum(totals(rows, time, previous.orders));
    if (!Number.isSafeInteger(total)) invalid();
    replaceBikeCosts(
      id,
      rows,
      actor,
      true,
      String(data.get("cost_version")),
      job,
    );
    if (JSON.stringify(previous.time) !== JSON.stringify(time)) {
      db.prepare("DELETE FROM bike_time WHERE bike_id=? AND job_id=?").run(
        id,
        job,
      );
      const add = db.prepare(
        "INSERT INTO bike_time(bike_id,job_id,position,description,hundredths,rate,deduct) VALUES(?,?,?,?,?,?,?)",
      );
      time.forEach((line, i) =>
        add.run(
          id,
          job,
          i,
          line.description,
          line.hundredths,
          line.rate,
          line.deduct,
        ),
      );
      logAudit(
        actor,
        "bike.time",
        String(id),
        JSON.stringify({ job, prior: previous.time, time }),
      );
    }
  },
);
export function syncCancellation(job: number, cancel: boolean, actor: string) {
  const row = db
    .prepare(
      "SELECT j.bike_id id FROM service_jobs j JOIN work_links w ON w.job_id=j.id WHERE j.id=? AND w.internal=1",
    )
    .get(job) as { id: number | null } | undefined;
  if (!row || cancel === voided(job)) return;
  const lines = row.id ? getBikeCosts(row.id, job) : [];
  const movements = moveParts(cancel ? lines : [], cancel ? [] : lines, true);
  db.prepare(
    cancel
      ? "INSERT INTO void_work(job_id) VALUES(?)"
      : "DELETE FROM void_work WHERE job_id=?",
  ).run(job);
  logAudit(
    actor,
    "bike.costs",
    String(row.id),
    JSON.stringify({ job, cancel, movements }),
  );
}
