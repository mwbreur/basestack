import { db, logAudit, listBikes } from "./db";
import { type Reg, initial, compact, plate } from "./vehicle";
import { makeList, makeKey, cleanName } from "./intake";
import { customer } from "./customers";
import { hasPerm } from "./permissions";
export function makes() {
  return makeList(
    db
      .prepare("SELECT name FROM bike_makes UNION SELECT make FROM bikes")
      .pluck()
      .all() as string[],
  );
}
export function rememberMake(value: string) {
  const name =
    makes().find((m) => makeKey(m) === makeKey(value)) ?? cleanName(value);
  db.prepare("INSERT OR IGNORE INTO bike_makes(name) VALUES(?)").run(name);
  return name;
}
export function registration(id: number): Reg {
  return (
    (db.prepare("SELECT * FROM bike_registration WHERE bike_id=?").get(id) as
      | Reg
      | undefined) ?? initial
  );
}
export class RegistrationError extends Error {
  constructor(
    public reason: "invalid" | "invalidIdentifier" | "bad" | "duplicate",
    public match?: number,
  ) {
    super(reason);
  }
}
export function readRegistration(
  data: FormData,
  id: number | undefined,
  role: string,
) {
  const prior = registration(id ?? 0);
  const value = (k: string) => String(data.get(k) ?? "").trim();
  const owner = value("owner") as Reg["owner"],
    purpose = value("purpose") as Reg["purpose"];
  const old = id
    ? (db.prepare("SELECT * FROM bikes WHERE id=?").get(id) as
        | {
            price_cents: number;
            status: "available" | "reserved" | "sold";
            hidden: number;
          }
        | undefined)
    : undefined;
  if (
    (id && !old) ||
    prior.archived ||
    Number(value("revision")) !== prior.revision ||
    !["company", "customer", "unknown"].includes(owner) ||
    !["workshop", "stock", "personal", "parts"].includes(purpose) ||
    (owner !== "company" && purpose !== "workshop")
  )
    throw new RegistrationError("bad");
  const permitted = hasPerm(role, "customers");
  if (
    !permitted &&
    ((id && prior.owner !== owner) || (!id && owner === "company"))
  )
    throw new RegistrationError("bad");
  const customer_id =
    owner === "customer"
      ? permitted
        ? value("customer_id")
          ? Number(value("customer_id"))
          : null
        : prior.customer_id
      : null;
  if (
    customer_id !== null &&
    customer_id !== prior.customer_id &&
    (!Number.isSafeInteger(customer_id) ||
      customer(customer_id)?.archived !== 0)
  )
    throw new RegistrationError("bad");
  const imported = prior.imported || Number(data.has("imported"));
  const kenteken = plate(value("kenteken")),
    frame_number = compact(value("frame_number"));
  if (
    (purpose !== "parts" && !kenteken && !imported) ||
    (purpose !== "parts" && imported && !frame_number) ||
    (kenteken && !/^[A-Z0-9]{6}$/.test(compact(kenteken))) ||
    (frame_number && !/^[A-Z0-9]{1,100}$/.test(frame_number))
  )
    throw new RegistrationError(
      purpose === "parts" ? "invalidIdentifier" : "invalid",
    );
  const duplicate = listBikes().find(
    (b) =>
      b.id !== id &&
      ((kenteken && compact(b.kenteken || "") === compact(kenteken)) ||
        (frame_number && compact(b.frame_number || "") === frame_number)),
  );
  if (duplicate) throw new RegistrationError("duplicate", duplicate.id);
  const stock = purpose === "stock" && owner === "company";
  const publish =
    stock &&
    ["on", "1", "true"].includes(value("publish")) &&
    (!id || prior.owner === "company");
  const r: Reg = {
    owner,
    purpose,
    customer_id,
    imported,
    foreign_plate: imported ? value("foreign_plate").slice(0, 30) : "",
    country: imported ? value("country").slice(0, 80) : "",
    notes: value("private_notes").slice(0, 4000),
    revision: prior.revision + 1,
    archived: 0,
  };
  return { r, prior, old, stock, publish, kenteken, frame_number };
}
export function storeRegistration(
  id: number,
  input: ReturnType<typeof readRegistration>,
  actor: string,
) {
  const { r, prior, old, publish } = input;
  db.prepare(
    `INSERT INTO bike_registration(bike_id,owner,purpose,customer_id,imported,foreign_plate,country,notes,revision)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(bike_id) DO UPDATE SET owner=excluded.owner,purpose=excluded.purpose,
 customer_id=excluded.customer_id,imported=excluded.imported,foreign_plate=excluded.foreign_plate,country=excluded.country,
 notes=excluded.notes,revision=excluded.revision`,
  ).run(
    id,
    r.owner,
    r.purpose,
    r.customer_id,
    r.imported,
    r.foreign_plate,
    r.country,
    r.notes,
    r.revision,
  );
  db.prepare("UPDATE bikes SET hidden=? WHERE id=?").run(Number(!publish), id);
  if (
    !prior.revision ||
    r.owner !== prior.owner ||
    r.customer_id !== prior.customer_id
  ) {
    if (old && !prior.revision && r.owner !== prior.owner)
      db.prepare(
        "INSERT INTO bike_owners(bike_id,owner,since,ended) SELECT id,'company',created_at,unixepoch() FROM bikes WHERE id=?",
      ).run(id);
    db.prepare(
      "UPDATE bike_owners SET ended=unixepoch() WHERE bike_id=? AND ended IS NULL",
    ).run(id);
    db.prepare(
      "INSERT INTO bike_owners(bike_id,owner,customer_id) VALUES(?,?,?)",
    ).run(id, r.owner, r.customer_id);
  }
  logAudit(actor, "bike.registration", String(id));
}
export function photoFolder(id: number) {
  const r = registration(id);
  return (r.purpose === "stock" ? "bikes/" : "workshop/") + id;
}

export const archiveBike = db.transaction(
  (id: number, actor: string, archive: boolean) => {
    if (!db.prepare("SELECT 1 FROM bikes WHERE id=?").get(id))
      throw new RegistrationError("bad");
    db.prepare(
      `INSERT INTO bike_registration(bike_id,owner,purpose,imported,foreign_plate,country,notes,archived)
 VALUES(?,'company','stock',0,'','','',?) ON CONFLICT(bike_id) DO UPDATE SET archived=excluded.archived,revision=revision+1`,
    ).run(id, Number(archive));
    db.prepare("UPDATE bikes SET hidden=1 WHERE id=?").run(id);
    logAudit(actor, archive ? "bike.archive" : "bike.restore", String(id));
  },
);
export function fleet() {
  return db
    .prepare(
      `SELECT b.id,b.make,b.model,b.year,b.kenteken,b.frame_number,b.mileage,
 coalesce(r.owner,'company') owner,coalesce(r.purpose,'stock') purpose,r.customer_id,coalesce(r.archived,0) archived,
 (SELECT j.id FROM service_jobs j WHERE j.bike_id=b.id ORDER BY j.id DESC LIMIT 1) job,
 (SELECT s.name FROM service_jobs j LEFT JOIN job_statuses s ON s.id=j.status WHERE j.bike_id=b.id ORDER BY j.id DESC LIMIT 1) stage
 FROM bikes b LEFT JOIN bike_registration r ON b.id=r.bike_id ORDER BY b.id DESC`,
    )
    .all() as (Pick<Reg, "owner" | "purpose" | "customer_id" | "archived"> & {
    id: number;
    make: string;
    model: string;
    year: number;
    kenteken: string;
    frame_number: string;
    mileage: number;
    job: number | null;
    stage: string | null;
  })[];
}
