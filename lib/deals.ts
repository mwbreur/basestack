import { createHash } from "node:crypto";
import {
  db,
  logAudit,
  listJobItems,
  getBikeCosts,
  getBikePurchasePrice,
  setBikePurchasePrice,
  replaceBikeCosts,
  type BikeCost,
  setJobStatus,
} from "./db";
import { registration } from "./registration";
import { customer } from "./customers";
import { saveOrder } from "./orders";
import { hours } from "./costs";
import { totals, sum } from "./cost-math";
import { currencyCode } from "./format";
import { hasPerm } from "./permissions";
import type { Reg } from "./vehicle";

export type Deal = {
  id: number;
  day: string;
  kind: "purchase" | "trade" | "sale";
  customer_id: number | null;
  amount: number;
  purchase: number | null;
  expenses: number | null;
  margin: number | null;
  currency: string;
  destination: Reg["purpose"];
  snapshot: string;
};
export const deals = (id: number) =>
  db
    .prepare("SELECT * FROM bike_deals WHERE bike_id=? ORDER BY id DESC")
    .all(id) as Deal[];
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(
    new Date(),
  );
export function preview(id: number) {
  const r = registration(id);
  const bike = db
    .prepare(
      "SELECT make,model,kenteken,frame_number,price_cents,status,hidden FROM bikes WHERE id=?",
    )
    .get(id) as {
    make: string;
    model: string;
    kenteken: string;
    frame_number: string;
    price_cents: number;
    status: string;
    hidden: number;
  };
  if (!bike || r.archived) throw Error("stale");
  const sale = r.owner === "company";
  const jobs = db
    .prepare(
      `SELECT j.id, j.status, s.name stage, w.revision, coalesce(w.internal,0) internal,
 i.id invoice,v.job_id voided FROM service_jobs j
 LEFT JOIN work_links w ON w.job_id=j.id LEFT JOIN job_statuses s ON s.id=j.status
 LEFT JOIN invoices i ON i.job_id=j.id LEFT JOIN void_work v ON v.job_id=j.id
 WHERE j.bike_id=? AND NOT EXISTS(SELECT 1 FROM settled_jobs WHERE job_id=j.id) ORDER BY j.id`,
    )
    .all(id) as {
    id: number;
    stage: string | null;
    revision: number | null;
    internal: number;
    invoice: number | null;
    voided: number | null;
  }[];
  const active = (j: (typeof jobs)[number]) =>
    !["Gereed", "Afgehaald", "Geannuleerd"].includes(j.stage ?? "");
  const internal = jobs
    .filter((j) => j.internal)
    .map((j) => ({
      ...j,
      rows: getBikeCosts(id, j.id),
      time: hours(id, j.id),
    }));
  const outstanding = jobs
    .filter((j) => !j.internal && active(j))
    .map((j) => ({
      ...j,
      items: j.invoice
        ? []
        : listJobItems(j.id).map((i) => {
            const part = i.part_id
              ? (db
                  .prepare(
                    "SELECT buy_price_incl_cents cents, stock_qty stock FROM parts_catalog WHERE id=?",
                  )
                  .get(i.part_id) as
                  | { cents: number | null; stock: number }
                  | undefined)
              : undefined;
            return {
              id: i.id,
              partId: i.part_id,
              label: i.label || i.part_name || i.kind,
              qty: i.qty,
              cents: part?.cents ?? null,
              stock: part?.stock ?? 0,
            };
          }),
    }));
  const rows = getBikeCosts(id),
    time = hours(id),
    purchase = getBikePurchasePrice(id);
  const last = db
    .prepare(
      "SELECT id,day FROM bike_deals WHERE bike_id=? ORDER BY id DESC LIMIT 1",
    )
    .get(id) as Pick<Deal, "id" | "day"> | undefined;
  const costs = totals(
    rows,
    time,
    internal.filter((j) => !j.voided).map((j) => totals(j.rows, j.time)),
  );
  const pending = [
    ...rows,
    ...internal.filter((j) => !j.voided).flatMap((j) => j.rows),
  ].some((l) => l.pending);
  const currency = currencyCode();
  const stamp = createHash("sha256")
    .update(
      JSON.stringify([
        id,
        r,
        bike,
        jobs,
        internal,
        outstanding,
        rows,
        time,
        purchase,
        last?.id,
        currency,
      ]),
    )
    .digest("hex");
  return {
    id,
    r,
    bike,
    sale,
    stamp,
    internal,
    rows,
    time,
    costs,
    model: {
      sale,
      stamp,
      currency,
      ask: bike.price_cents,
      purchase,
      expenses: sum(costs),
      day: today(),
      minDay: last?.day,
      orders: sale ? [] : outstanding,
      open: internal.filter(active).map((j) => j.id),
      pending,
    },
  };
}
export type DealModel = ReturnType<typeof preview>["model"];
function money(value: FormDataEntryValue | null) {
  const s = String(value ?? "")
    .trim()
    .replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s) || Number(s) > 5000000)
    throw Error("amount");
  return Math.round(Number(s) * 100);
}
export const transfer = db.transaction(
  (id: number, f: FormData, actor: string, role: string) => {
    if (!hasPerm(role, "customers") || !hasPerm(role, "vehicles"))
      throw Error("permission");
    const { model: m, r, sale, internal, rows, time, costs } = preview(id);
    if (f.get("stamp") !== m.stamp) throw Error("stale");
    const day = String(f.get("day") ?? "");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      day > m.day ||
      day < (m.minDay ?? "1900-01-01")
    )
      throw Error("day");
    const kind = String(f.get("kind")),
      dest = sale ? "workshop" : String(f.get("destination"));
    if (
      (sale ? kind !== "sale" : !["purchase", "trade"].includes(kind)) ||
      !["stock", "workshop", "personal", "parts"].includes(dest)
    )
      throw Error("invalid");
    const amount = money(f.get("amount"));
    if (sale && amount === 0) throw Error("amount");
    const client = sale
      ? f.get("customer_id")
        ? Number(f.get("customer_id"))
        : null
      : r.customer_id;
    if (
      sale &&
      client !== null &&
      (!Number.isSafeInteger(client) || customer(client)?.archived !== 0)
    )
      throw Error("buyer");
    const purchase = sale ? (m.purchase ?? money(f.get("purchase"))) : amount;
    const margin = sale ? amount - purchase - m.expenses : null;
    if (sale && (m.pending || m.open.length)) throw Error("pending");
    if (
      !sale &&
      (rows.length ||
        time.length ||
        m.purchase !== null ||
        internal.some((j) => j.rows.length || j.time.length))
    )
      throw Error("existing");
    const lock: number[] = [];
    const choices: {
      job: number;
      choice: string;
      lines: { item: number; source: string }[];
    }[] = [];
    const moved: BikeCost[] = [];
    let follow: number | null = null;
    if (sale) lock.push(...internal.map((j) => j.id));
    else {
      for (const job of m.open) {
        if (!f.has("retain_" + job)) throw Error("decision");
        choices.push({ job, choice: "keep", lines: [] });
      }
      for (const job of m.orders) {
        const choice = String(f.get("job_" + job.id));
        if (!["keep", "finish", "cancel"].includes(choice))
          throw Error("decision");
        const decision: (typeof choices)[number] = {
          job: job.id,
          choice,
          lines: [],
        };
        choices.push(decision);
        if (choice === "keep") continue;
        if (!hasPerm(role, "jobs") || (choice === "cancel" && job.invoice))
          throw Error("decision");
        setJobStatus(job.id, choice === "finish" ? "Gereed" : "Geannuleerd");
        if (choice === "finish") continue;
        lock.push(job.id);
        for (const item of job.items) {
          const source = String(f.get("line_" + item.id));
          decision.lines.push({ item: item.id, source });
          if (source === "skip") continue;
          if (
            !hasPerm(role, "inventory") ||
            !(item.partId ? ["stock", "supplier"] : ["cost"]).includes(source)
          )
            throw Error("decision");
          moved.push({
            description: item.label.slice(0, 160),
            partId: item.partId,
            qty: item.qty,
            pending: Number(source === "supplier"),
            cents: money(f.get("unit_" + item.id)),
          });
        }
      }
    }
    // The transfer date is a business date. Ownership intervals record when the registry changed.
    const owner = sale ? (client ? "customer" : "unknown") : "company";
    if (
      !db
        .prepare("SELECT 1 FROM bike_owners WHERE bike_id=? AND ended IS NULL")
        .get(id)
    )
      db.prepare(
        "INSERT INTO bike_owners(bike_id,owner,customer_id,since) SELECT id,?,?,created_at FROM bikes WHERE id=?",
      ).run(r.owner, r.customer_id, id);
    db.prepare(
      "UPDATE bike_owners SET ended=unixepoch() WHERE bike_id=? AND ended IS NULL",
    ).run(id);
    db.prepare(
      "INSERT INTO bike_owners(bike_id,owner,customer_id) VALUES(?,?,?)",
    ).run(id, owner, sale ? client : null);
    db.prepare(
      `INSERT INTO bike_registration(bike_id,owner,purpose,customer_id,imported,foreign_plate,country,notes)
 VALUES(?,?,?,?,0,'','','') ON CONFLICT(bike_id) DO UPDATE SET owner=excluded.owner,purpose=excluded.purpose,
 customer_id=excluded.customer_id,revision=revision+1`,
    ).run(id, owner, dest, sale ? client : null);
    db.prepare(
      "UPDATE bikes SET hidden=1,status=?,price_cents=0 WHERE id=?",
    ).run(sale ? "sold" : "available", id);
    if (!sale && (f.has("continue") || moved.length)) {
      if (!hasPerm(role, "jobs")) throw Error("permission");
      const data = new FormData();
      data.set("order_type", "internal");
      data.set("bike_id", String(id));
      data.set("description", "Motoschurink · " + day);
      follow = saveOrder(0, data, [], actor, role);
      if (moved.length)
        replaceBikeCosts(id, moved, actor, true, undefined, follow);
    }
    const snapshot = sale
      ? { rows, time, internal, costs, ask: m.ask }
      : { choices, follow, moved };
    const deal = Number(
      db
        .prepare(
          `INSERT INTO bike_deals(bike_id,kind,day,customer_id,amount,currency,purchase,expenses,margin,destination,snapshot,actor)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          id,
          kind,
          day,
          client,
          amount,
          m.currency,
          purchase,
          sale ? m.expenses : null,
          margin,
          dest,
          JSON.stringify(snapshot),
          actor,
        ).lastInsertRowid,
    );
    for (const job of lock)
      db.prepare("INSERT INTO settled_jobs(job_id,deal_id) VALUES(?,?)").run(
        job,
        deal,
      );
    if (sale) {
      // Direct lines now belong to the immutable sale. Consumed stock stays consumed.
      db.prepare("DELETE FROM bike_costs WHERE bike_id=?").run(id);
      db.prepare("DELETE FROM bike_time WHERE bike_id=? AND job_id=0").run(id);
    }
    setBikePurchasePrice(id, sale ? null : amount);
    logAudit(
      actor,
      "bike." + kind,
      String(id),
      JSON.stringify({ deal, follow, lock }),
    );
    return deal;
  },
);
