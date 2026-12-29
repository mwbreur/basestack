import { recordMileage } from "./odometer";
import { hasExpenses, voided } from "./costs";
import {
  db,
  createServiceJob,
  settled,
  getServiceJob,
  applyTemplateToJob,
  listTemplateItems,
  logAudit,
  getInvoiceForJob,
} from "./db";
import { customer, customers } from "./customers";
import { displayName } from "./customer-fields";
import { hasPerm } from "./permissions";
import { registration, fleet } from "./registration";

export type Intake = {
  job_id: number;
  internal: number;
  customer_id: number | null;
  reading: number | null;
  unit: string;
  fuel: string;
  keys: number | null;
  damage: string;
  remarks: string;
  revision: number;
};
export function intake(id: number) {
  return db.prepare("SELECT * FROM work_links WHERE job_id=?").get(id) as
    | Intake
    | undefined;
}
export function intakePhotos(id: number) {
  return db
    .prepare("SELECT path FROM intake_photos WHERE job_id=? ORDER BY id")
    .pluck()
    .all(id) as string[];
}
export function choices(role: string, job = 0) {
  const existing = job ? getServiceJob(job) : undefined;
  const link = job ? intake(job) : undefined;
  const canSee = hasPerm(role, "customers");
  const rows = canSee
    ? [
        ...customers(),
        ...customers(true).filter((c) => c.id === link?.customer_id),
      ]
    : null;
  const bikes = fleet()
    .filter((b) => !b.archived || b.id === existing?.bike_id)
    .map((b) => ({
      id: b.id,
      mileage: b.mileage,
      customer: canSee ? b.customer_id : null,
      company: b.owner === "company",
      label: [
        b.kenteken || (!b.frame_number ? "#" + b.id : ""),
        b.make + " " + b.model,
        b.year,
        b.frame_number,
      ]
        .filter(Boolean)
        .join(" · "),
    }));
  return { rows, bikes };
}
export function history(id: number) {
  return db
    .prepare(
      `SELECT j.id,j.description,s.name status,j.created_at,i.id invoice,d.number,
 EXISTS(SELECT 1 FROM invoice_documents WHERE job_id=j.id AND kind='credit') credited
 FROM work_links w JOIN service_jobs j ON j.id=w.job_id LEFT JOIN job_statuses s ON s.id=j.status
 LEFT JOIN invoices i ON i.job_id=j.id LEFT JOIN invoice_documents d ON d.job_id=j.id AND d.kind='invoice'
 WHERE w.customer_id=? ORDER BY j.id DESC`,
    )
    .all(id) as {
    id: number;
    description: string;
    status: string | null;
    created_at: number;
    invoice: number | null;
    number: string | null;
    credited: number;
  }[];
}

// Record the customer at the time of service, independent of future ownership.
export const saveOrder = db.transaction(
  (
    id: number,
    form: FormData,
    photos: string[],
    username: string,
    role: string,
  ) => {
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const integer = (k: string, max = Number.MAX_SAFE_INTEGER) => {
      if (!text(k)) return null;
      const n = Number(text(k));
      if (!/^\d+$/.test(text(k)) || !Number.isSafeInteger(n) || n > max)
        throw Error(
          k === "customer_id"
            ? "customer"
            : k === "bike_id"
              ? "bike"
              : "invalid number",
        );
      return n;
    };
    const before = id ? getServiceJob(id) : undefined;
    const old = id ? intake(id) : undefined;
    if (
      id &&
      (!before ||
        settled(id) ||
        db.prepare("SELECT 1 FROM invoice_documents WHERE job_id=?").get(id))
    )
      throw Error("locked");
    if ((integer("revision") ?? 0) !== (old?.revision ?? 0))
      throw Error("revision");
    const bike = integer("bike_id"),
      internal = text("order_type") === "internal",
      who = internal ? null : integer("customer_id");
    if (!["internal", "customer"].includes(text("order_type")))
      throw Error("type");
    if (
      bike !== null &&
      (!db.prepare("SELECT 1 FROM bikes WHERE id=?").get(bike) ||
        (registration(bike).archived && bike !== before?.bike_id))
    )
      throw Error("bike");
    if (
      id &&
      !getInvoiceForJob(id) &&
      (before?.bike_id !== bike || !!old?.internal !== internal)
    ) {
      if (
        hasExpenses(id) ||
        voided(id) ||
        (before?.bike_id != null &&
          before.bike_id !== bike &&
          old?.reading != null) ||
        (!!old?.internal !== internal &&
          db.prepare("SELECT 1 FROM service_job_items WHERE job_id=?").get(id))
      )
        throw Error("locked");
    }
    const allowed = hasPerm(role, "customers");
    if (!allowed && who !== null) throw Error("permission");
    const client = internal
      ? null
      : allowed
        ? who
        : ((id
            ? old?.customer_id
            : bike
              ? registration(bike).customer_id
              : null) ?? null);
    const c = client === null ? undefined : customer(client);
    if (client !== null && (!c || (c.archived && old?.customer_id !== client)))
      throw Error("customer");
    if (
      !allowed &&
      id &&
      (bike !== before?.bike_id || internal !== !!old?.internal)
    )
      throw Error("permission");
    const name =
      id && getInvoiceForJob(id)
        ? (before?.customer_name ?? null)
        : internal
          ? "Motoschurink"
          : c
            ? displayName(c)
            : allowed
              ? text("order_customer").slice(0, 120) || null
              : (before?.customer_name ?? null);
    if (
      id &&
      getInvoiceForJob(id) &&
      (internal ||
        client !== (old?.customer_id ?? null) ||
        bike !== before?.bike_id ||
        name !== before?.customer_name)
    )
      throw Error("draft");
    const description = text("description").slice(0, 2000);
    if (!before) {
      id = createServiceJob(bike, name, description);
      const template = integer("template_id");
      if (template !== null) {
        if (!listTemplateItems(template).length) throw Error("template");
        if (internal) throw Error("internal template");
        applyTemplateToJob(id, template);
      }
      db.prepare(
        "UPDATE service_jobs SET status=(SELECT id FROM job_statuses WHERE name='Aangemeld') WHERE id=?",
      ).run(id);
    } else
      db.prepare(
        "UPDATE service_jobs SET customer_name=?,bike_id=?,description=? WHERE id=?",
      ).run(name, bike, description, id);
    const unit = text("unit") || "km",
      fuel = text("fuel");
    if (
      !["km", "mi"].includes(unit) ||
      !["", "0", "¼", "½", "¾", "1"].includes(fuel)
    )
      throw Error("unit");
    db.prepare(
      `INSERT INTO work_links(job_id,customer_id,internal,reading,unit,fuel,keys,damage,remarks)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET customer_id=excluded.customer_id,
 internal=excluded.internal,reading=excluded.reading,unit=excluded.unit,fuel=excluded.fuel,keys=excluded.keys,
 damage=excluded.damage,remarks=excluded.remarks,revision=revision+1`,
    ).run(
      id,
      client,
      Number(internal),
      integer("reading", 9999999),
      unit,
      fuel,
      integer("keys", 99),
      text("damage").slice(0, 4000),
      text("remarks").slice(0, 4000),
    );
    const reading = integer("reading", 9999999);
    if (old?.reading != null && reading === null)
      throw Error("missing reading");
    if (
      bike &&
      reading !== null &&
      (old?.reading !== reading ||
        old.unit !== unit ||
        before?.bike_id !== bike)
    ) {
      recordMileage(bike, id, reading, unit, form, username);
    }
    for (const path of photos)
      db.prepare("INSERT INTO intake_photos(job_id,path) VALUES (?,?)").run(
        id,
        path,
      );
    logAudit(username, before ? "work.update" : "work.create", String(id));
    return id;
  },
);
