import { createHash } from "node:crypto";
import { db, logAudit } from "./db";
import {
  type Billing,
  type Contact,
  type Customer,
  type Field,
  type Result,
  type Summary,
  fold,
  limits,
  person,
  phoneKey,
} from "./customer-fields";

const summary =
  "id, first_name, last_name, company, phone, email, city, archived";
export function customers(archived = false) {
  return db
    .prepare(
      "SELECT " +
        summary +
        " FROM customers WHERE archived=? ORDER BY name_key, id",
    )
    .all(Number(archived)) as Summary[];
}
export function customer(id: number) {
  return db.prepare("SELECT * FROM customers WHERE id=?").get(id) as
    | Customer
    | undefined;
}
export function billing(id: number) {
  return db
    .prepare(
      "SELECT first_name,last_name,company,city,postcode,street,house_number,addition FROM customers WHERE id=? AND archived=0",
    )
    .get(id) as Billing | undefined;
}

const keys = Object.keys(limits) as Field[];
// Serialize duplicate checks with writes. A warning can only be acknowledged
// for the same identity and the same versions of the matching contacts.
export const saveCustomer = db.transaction(
  (actor: string, id: number, revision: number, data: FormData): Result => {
    const c = {} as Contact;
    for (const key of keys) {
      const value = data.get(key);
      if (typeof value !== "string" || value.length > limits[key])
        return { error: "invalid" };
      c[key] = value.trim();
    }
    if (!person(c) && !c.company) return { error: "missing" };
    if (
      (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) ||
      (c.phone &&
        (!/^[+0-9 ().-]+$/.test(c.phone) || phoneKey(c.phone).length < 5))
    )
      return { error: "invalid" };
    const old = customer(id);
    if (id !== 0 && (!old || old.archived || old.revision !== revision))
      return { error: "stale" };
    const name = fold(person(c) || c.company),
      phone = phoneKey(c.phone),
      mail = c.email.toLowerCase();
    const identity = [name, phone, mail];
    if (
      !old ||
      name !== fold(person(old) || old.company) ||
      phone !== phoneKey(old.phone) ||
      mail !== old.email.toLowerCase()
    ) {
      const hits = db
        .prepare(
          "SELECT " +
            summary +
            `, revision FROM customers
      WHERE id<>? AND (name_key=? OR (phone_key<>'' AND phone_key=?) OR (email_key<>'' AND email_key=?))
      ORDER BY archived, id`,
        )
        .all(id, ...identity) as (Summary & { revision: number })[];
      if (hits.length) {
        const token = createHash("sha256")
          .update(
            JSON.stringify([id, identity, hits.map((h) => [h.id, h.revision])]),
          )
          .digest("hex");
        if (data.get("confirm") !== token)
          return { error: "duplicate", matches: hits, token };
      }
    }
    const fields = [...keys, "name_key", "phone_key", "email_key"];
    const values = [...keys.map((k) => c[k]), ...identity];
    if (id) {
      db.prepare(
        `UPDATE customers SET ${fields.map((k) => k + "=?").join(",")},revision=revision+1 WHERE id=?`,
      ).run(...values, id);
      logAudit(actor, "customer.update", String(id));
    } else {
      id = Number(
        db
          .prepare(
            `INSERT INTO customers (${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`,
          )
          .run(...values).lastInsertRowid,
      );
      logAudit(actor, "customer.create", String(id));
    }
    return { id, billing: billing(id)! };
  },
);

export const setArchived = db.transaction(
  (actor: string, id: number, revision: number, archive: boolean) => {
    const updated = db
      .prepare(
        "UPDATE customers SET archived=?,revision=revision+1 WHERE id=? AND revision=? AND archived<>?",
      )
      .run(Number(archive), id, revision, Number(archive));
    if (!updated.changes) return false;
    logAudit(
      actor,
      archive ? "customer.archive" : "customer.restore",
      String(id),
    );
    return true;
  },
);
