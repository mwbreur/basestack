import { migrateLedger, importIssuedInvoices } from "./invoice-ledger.mjs";
import { migrate } from "./migrate";
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** SQLite backing store — single file, WAL mode, auto-created on first import. */
const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// Issue #68: regression runs point BASESTACK_DB_FILE at a throwaway database so tests never
// touch the operator's live data/motoschurink.db (no leaked rows, no shared throttle state).
export const db = new Database(process.env.BASESTACK_DB_FILE ?? path.join(dataDir, "motoschurink.db"));
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','admin')),
  scrypt_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  passkey_cred TEXT,                -- base64url WebAuthn public key (JSON)
  passkey_counter INTEGER DEFAULT 0,
  failed INTEGER DEFAULT 0,
  locked_until INTEGER DEFAULT 0,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);
CREATE TABLE IF NOT EXISTS bikes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  make TEXT NOT NULL, model TEXT NOT NULL, year INTEGER NOT NULL,
  price_cents INTEGER NOT NULL, mileage INTEGER NOT NULL,
  engine_cc INTEGER, power_kw REAL,
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','sold')),
  description TEXT DEFAULT '',
  frame_number TEXT NOT NULL DEFAULT '',
  kenteken TEXT NOT NULL DEFAULT '',
  created_at INTEGER DEFAULT (strftime('%s','now'))
);
CREATE TABLE IF NOT EXISTS bike_costs (
  bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  description TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 0 AND 500000000),
  PRIMARY KEY(bike_id, position)
);
CREATE TABLE IF NOT EXISTS bike_purchase_prices (
  bike_id INTEGER PRIMARY KEY REFERENCES bikes(id) ON DELETE CASCADE,
  purchase_price_cents INTEGER NOT NULL CHECK(purchase_price_cents >= 0 AND purchase_price_cents <= 500000000)
);
CREATE TABLE IF NOT EXISTS bike_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
  path TEXT NOT NULL,               -- relative to uploads/, e.g. bikes/3/ab12….webp
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS inkoop_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
  kenteken TEXT NOT NULL, mileage INTEGER NOT NULL, notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'nieuw' CHECK(status IN ('nieuw','beoordeeld','geaccepteerd','afgekeurd')),
  created_at INTEGER DEFAULT (strftime('%s','now'))
);
CREATE TABLE IF NOT EXISTS request_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES inkoop_requests(id) ON DELETE CASCADE,
  path TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
  preferred_date TEXT, notes TEXT DEFAULT '',
  created_at INTEGER DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_bikes_status ON bikes(status);
CREATE INDEX IF NOT EXISTS idx_photos_bike ON bike_photos(bike_id, position);
`);

/* Issue #30/#76: the legacy users.role CHECK widening used to be an ad-hoc,
 * non-atomic db.exec here. It now lives in lib/migrate.ts (registry version 1,
 * transactional + verified) and is applied by migrate(db) below. */

/* Issue #30: audit trail for sensitive actions (user & role changes). */
db.exec(`CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);
export const logAudit = (actor: string, action: string, target?: string, detail?: string): void => {
  db.prepare("INSERT INTO audit_log (actor, action, target, detail) VALUES (?,?,?,?)").run(actor, action, target ?? null, detail ?? null);
};
export const listAudit = (limit = 100) =>
  db.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?").all(limit) as { id:number; actor:string; action:string; target:string|null; detail:string|null; created_at:number }[];

/* ── typed helpers ─────────────────────────────────────────────────────── */

export interface BikeRow {
  category_id?: number | null;
  id: number; slug: string; make: string; model: string; year: number;
  price_cents: number; mileage: number; engine_cc: number | null; power_kw: number | null;
  status: "available" | "reserved" | "sold"; description: string;
  /** Admin-only private identifiers - never rendered on customer-facing pages. */
  frame_number: string; kenteken: string;
  created_at: number;
  /** 1 = explicit 'verbergen' from /admin/bikes — bike drops out of public listings. */
  hidden?: number;
}
export interface PhotoRow { id: number; bike_id: number; path: string; position: number }
export interface InkoopRow {
  id: number; name: string; phone: string; email: string; kenteken: string;
  mileage: number; notes: string; status: "nieuw" | "beoordeeld" | "geaccepteerd" | "afgekeurd";
  created_at: number;
}

export const listBikes = (opts: { sort?: string; categoryIds?: number[]; scope?: "public"|"stock" } = {}) => {
  const source = opts.scope === "public" ? "public_bikes" : opts.scope === "stock" ? "sales_stock" : "bikes";
  const sortMap: Record<string, string> = {
    price_asc: "price_cents ASC", price_desc: "price_cents DESC",
    year_desc: "year DESC", year_asc: "year ASC", mileage_desc: "mileage DESC",
  };
  const order = sortMap[opts.sort ?? ""] ?? "created_at DESC";
  // Issue #27: optional category scoping (public inventory filter). NULL category rows are
  // excluded when a scope is given, so every listed bike always belongs to one visible category.
  if (opts.categoryIds && opts.categoryIds.length) {
    const ids = opts.categoryIds.map(() => "?").join(",");
    return db.prepare(`SELECT * FROM ${source} WHERE COALESCE(category_id,0) IN (${ids}) ORDER BY ${order}`).all(...opts.categoryIds) as BikeRow[];
  }
  return db.prepare(`SELECT * FROM ${source} ORDER BY ${order}`).all() as BikeRow[];
};

/** Single-bike lookup with its dynamic field values resolved (undefined when the slug is unknown). */
export function getBike(slug: string): (Omit<BikeRow, "hidden"> & { field_values: Record<string, string> }) | undefined {
  const row = db.prepare("SELECT * FROM public_bikes WHERE slug = ?").get(slug) as BikeRow | undefined;
  if (!row) return undefined;
  const { hidden: _hidden, ...rest } = row; // public detail pages must not leak admin-only flags
  return { ...rest, field_values: getBikeFieldValues(row.id) };
}

export const publicPhotos = (bikeId:number) => bikePhotos(bikeId).filter(p=>p.path.startsWith("bikes/"));
export const bikePhotos = (bikeId: number) =>
  db.prepare("SELECT * FROM bike_photos WHERE bike_id = ? ORDER BY position").all(bikeId) as PhotoRow[];

export const featuredBikes = (n = 4) =>
  db.prepare("SELECT * FROM public_bikes WHERE status = 'available' ORDER BY created_at DESC LIMIT ?").all(n) as BikeRow[];

/** Every non-hidden bike (sold/reserved included) — feeds the home-page marquee. */
export const marqueeBikes = () =>
  db.prepare("SELECT * FROM public_bikes WHERE COALESCE(hidden,0) = 0 ORDER BY created_at DESC").all() as BikeRow[];

/** 'Verbergen' toggle: hidden bikes drop out of the public marquee and /motoren listing. */
export const setBikeHidden = (id: number, hidden: boolean): void => {
  db.prepare("UPDATE bikes SET hidden = ? WHERE id IN (SELECT id FROM sales_stock WHERE id=?)").run(hidden ? 1 : 0, id);
};

export const upsertBike = (b: Partial<BikeRow & { category_id?: number | null }> & { make: string; model: string; year: number; price_cents: number; mileage: number }) => {
  if (b.id) {
    const sets: string[] = []; const vals: unknown[] = [];
    for (const k of ["slug","make","model","year","price_cents","mileage","engine_cc","power_kw","status","description","frame_number","kenteken","category_id"]) {
      if (k in b) { sets.push(`${k} = ?`); vals.push((b as Record<string, unknown>)[k]); }
    }
    if (sets.length) db.prepare(`UPDATE bikes SET ${sets.join(", ")} WHERE id = ?`).run(...vals, b.id);
    return b.id;
  }
  const slugBase = `${b.make}-${b.model}-${b.year}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  let slug = slugBase;
  let suffix = 2;
  while (db.prepare("SELECT 1 FROM bikes WHERE slug=?").get(slug)) slug = slugBase + "-" + suffix++;
  // Every new bike starts in the default category unless the caller picked another one (#27).
  const categoryId = b.category_id ?? (db.prepare("SELECT id FROM vehicle_categories ORDER BY archived ASC, sort_order ASC, id ASC LIMIT 1").get() as { id: number } | undefined)?.id;
  const info = categoryId
    ? db.prepare("INSERT INTO bikes (slug, make, model, year, price_cents, mileage, engine_cc, power_kw, status, description, frame_number, kenteken, category_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(slug, b.make, b.model, b.year, b.price_cents, b.mileage, b.engine_cc ?? null, b.power_kw ?? null, b.status ?? "available", b.description ?? "", b.frame_number ?? "", b.kenteken ?? "", categoryId)
    : db.prepare("INSERT INTO bikes (slug, make, model, year, price_cents, mileage, engine_cc, power_kw, status, description, frame_number, kenteken) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(slug, b.make, b.model, b.year, b.price_cents, b.mileage, b.engine_cc ?? null, b.power_kw ?? null, b.status ?? "available", b.description ?? "", b.frame_number ?? "", b.kenteken ?? "");
  return Number(info.lastInsertRowid);
};

/** Internal stock cost: deliberately separate from public bike rows. */
export type BikeCost = { description: string; cents: number; partId: number | null; qty: number; pending: number };
export const getBikeCosts = (id: number,job=0) => job?
  db.prepare("SELECT description,cents,part_id AS partId,qty,pending FROM work_costs WHERE bike_id=? AND job_id=? ORDER BY position").all(id,job) as BikeCost[] :
  db.prepare("SELECT description, cents, part_id AS partId, qty, pending FROM bike_costs WHERE bike_id=? ORDER BY position").all(id) as BikeCost[];

export const bikeCostVersion = (rows: BikeCost[]) =>
  crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");

export class BikeCostError extends Error {}

export function moveParts(prior:BikeCost[],rows:BikeCost[],inventory:boolean){
  const delta = new Map<number, number>();
  for (const [items, sign] of [[prior, 1], [rows, -1]] as const) {
    for (const item of items) {
      if (!Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > 999999 ||
          !Number.isSafeInteger(item.cents) || item.cents < 0 || item.cents > 500000000)
        throw new BikeCostError("invalidCost");
      if (![0,1].includes(item.pending) || (item.pending && !item.partId)) throw new BikeCostError("invalidCost");
      if (item.partId !== null) delta.set(item.partId, (delta.get(item.partId) ?? 0) + (item.pending ? 0 : sign * item.qty));
    }
  }
  if (!inventory && delta.size) throw new BikeCostError("inventoryRequired");
  const movements = [];
  for (const [partId, change] of delta) {
    const part = db.prepare("SELECT name, stock_qty FROM parts_catalog WHERE id=?").get(partId) as {name:string; stock_qty:number} | undefined;
    if (!part) throw new BikeCostError("staleCosts");
    if (!change) continue;
    const after = part.stock_qty + change;
    if (after < 0) throw new BikeCostError("stockShortage");
    db.prepare("UPDATE parts_catalog SET stock_qty=? WHERE id=?").run(after,partId);
    movements.push({partId, name:part.name, change, before:part.stock_qty, after});
  }
  return movements;
}

export function settled(job:number){
  return !!db.prepare("SELECT 1 FROM settled_jobs WHERE job_id=?").get(job);
}
export function checkInternal(id:number,job:number){
  if(settled(job)||!db.prepare(`SELECT 1 FROM service_jobs j JOIN work_links w ON w.job_id=j.id
   WHERE j.id=? AND j.bike_id=? AND w.internal=1 AND NOT EXISTS(SELECT 1 FROM void_work WHERE job_id=j.id)`).get(job,id))
   throw new BikeCostError("staleCosts");
}

// Compare aggregate quantities, including duplicate parts and replacements. The caller
// saves the motorcycle and its other fields in the same SQLite transaction.
export const replaceBikeCosts = db.transaction((id: number, rows: BikeCost[], actor: string, inventory: boolean, version?: string,job=0) => {
  if(job)checkInternal(id,job);
  const prior = getBikeCosts(id,job);
  const oldVersion = bikeCostVersion(prior);
  if (version !== undefined && oldVersion !== version) throw new BikeCostError("staleCosts");
  if (oldVersion === bikeCostVersion(rows)) return;
  const movements=moveParts(prior,rows,inventory);
  if(job){
    db.prepare("DELETE FROM work_costs WHERE job_id=?").run(job);
    const insert=db.prepare("INSERT INTO work_costs (job_id,bike_id,position,description,cents,part_id,qty,pending) VALUES (?,?,?,?,?,?,?,?)");
    rows.forEach((c,i)=>insert.run(job,id,i,c.description,c.cents,c.partId,c.qty,c.pending));
  }else{
  db.prepare("DELETE FROM bike_costs WHERE bike_id=?").run(id);
  const insert = db.prepare("INSERT INTO bike_costs (bike_id, position, description, cents, part_id, qty, pending) VALUES (?,?,?,?,?,?,?)");
  rows.forEach((c,i) => insert.run(id,i,c.description,c.cents,c.partId,c.qty,c.pending));
  }
  logAudit(actor,"bike.costs",String(id),JSON.stringify({job,prior,rows,movements}));
});

// A delivered order is received into stock and immediately allocated to its bike.
// Reject stale receipts, including a double click or a line moved by another user.
export const receiveBikePart = db.transaction((bikeId:number, position:number, version:string, actor:string, job=0) => {
  if(job){try{checkInternal(bikeId,job)}catch{return false}}
  const rows = getBikeCosts(bikeId,job);
  const line = rows[position];
  if (!line?.pending || !line.partId || bikeCostVersion(rows) !== version) return false;
  const part = db.prepare("SELECT name, stock_qty FROM parts_catalog WHERE id=?").get(line.partId) as {name:string; stock_qty:number}|undefined;
  if (!part) return false;
  const after = part.stock_qty + line.qty;
  db.prepare("UPDATE parts_catalog SET stock_qty=? WHERE id=?").run(after,line.partId);
  logAudit(actor,"bike.receipt",String(bikeId),JSON.stringify({job,movements:[{
    partId:line.partId,name:part.name,change:line.qty,before:part.stock_qty,after
  }]}));
  line.pending = 0;
  replaceBikeCosts(bikeId,rows,actor,true,version,job);
  return true;
});

export const getBikePurchasePrice = (bikeId: number): number | null => {
  const row = db.prepare("SELECT purchase_price_cents FROM bike_purchase_prices WHERE bike_id = ?").get(bikeId) as { purchase_price_cents: number } | undefined;
  return row?.purchase_price_cents ?? null;
};

export const setBikePurchasePrice = (bikeId: number, cents: number | null): void => {
  if (cents === null) {
    db.prepare("DELETE FROM bike_purchase_prices WHERE bike_id = ?").run(bikeId);
    return;
  }
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 500000000) throw new Error("Ongeldige aankoopprijs.");
  db.prepare("INSERT INTO bike_purchase_prices (bike_id, purchase_price_cents) VALUES (?, ?) ON CONFLICT(bike_id) DO UPDATE SET purchase_price_cents = excluded.purchase_price_cents").run(bikeId, cents);
};

export const setBikeStatus = (id: number, status: BikeRow["status"]) =>
  db.prepare("UPDATE bikes SET status = ? WHERE id = ?").run(status, id);

export const getBikeOptions = (id:number) =>
  (db.prepare("SELECT option_key FROM bike_options WHERE bike_id=? ORDER BY option_key").all(id) as {option_key:string}[]).map(row=>row.option_key);

export const setBikeOptions = (id:number, keys:Set<string>) => {
  db.prepare("DELETE FROM bike_options WHERE bike_id=?").run(id);
  const add = db.prepare("INSERT INTO bike_options (bike_id,option_key) VALUES (?,?)");
  for (const key of keys) add.run(id,key);
};

export const deleteBike = db.transaction((id: number, actor: string, inventory: boolean) => {
  replaceBikeCosts(id, [], actor, inventory);
  db.prepare("DELETE FROM bike_options WHERE bike_id=?").run(id);
  db.prepare("DELETE FROM bike_purchase_prices WHERE bike_id = ?").run(id);
  db.prepare("DELETE FROM bike_photos WHERE bike_id = ?").run(id);
  db.prepare("DELETE FROM bikes WHERE id = ?").run(id);
});

export const addPhoto = (bikeId: number, relPath: string) => {
  const pos = (db.prepare("SELECT COALESCE(MAX(position)+1,0) AS m FROM bike_photos WHERE bike_id = ?").get(bikeId) as { m: number }).m;
  db.prepare("INSERT INTO bike_photos (bike_id, path, position) VALUES (?,?,?)").run(bikeId, relPath, pos);
};

export const reorderPhotos = (bikeId: number, orderedIds: number[]) => {
  const stmt = db.prepare("UPDATE bike_photos SET position = ? WHERE id = ? AND bike_id = ?");
  const run = db.transaction((ids: number[]) => ids.forEach((pid, i) => stmt.run(i, pid, bikeId)));
  run(orderedIds);
};

export const removePhoto = (photoId: number) => db.prepare("DELETE FROM bike_photos WHERE id = ?").run(photoId);

/* inkoop inbox */
export const listInkoop = () =>
  db.prepare("SELECT * FROM inkoop_requests ORDER BY created_at DESC").all() as InkoopRow[];
export const getInkoop = (id: number) =>
  db.prepare("SELECT * FROM inkoop_requests WHERE id = ?").get(id) as InkoopRow | undefined;
export const inkoopPhotos = (reqId: number) =>
  db.prepare("SELECT * FROM request_photos WHERE request_id = ? ORDER BY id").all(reqId) as { id: number; path: string }[];
export const addInkoop = (r: Omit<InkoopRow, "id" | "status" | "created_at"> & { address?: string; postcode?: string }) => {
  const info = db.prepare(
    "INSERT INTO inkoop_requests (name, phone, email, kenteken, mileage, notes, address, postcode) VALUES (?,?,?,?,?,?,?,?)",
  ).run(r.name, r.phone, r.email, r.kenteken.toUpperCase().replace(/\s/g, ""), r.mileage, r.notes, r.address ?? "", r.postcode ?? "");
  return Number(info.lastInsertRowid);
};
export const addRequestPhoto = (reqId: number, relPath: string) =>
  db.prepare("INSERT INTO request_photos (request_id, path) VALUES (?,?)").run(reqId, relPath);
export const setInkoopStatus = (id: number, status: InkoopRow["status"]) =>
  db.prepare("UPDATE inkoop_requests SET status = ? WHERE id = ?").run(status, id);

/* appointments */
export interface AppointmentRow { service:string|null; state:string|null; reserved_minutes:string|null;  id: number; name: string; phone: string; email: string; preferred_date: string; notes: string; created_at: number }
export const listAppointments = (): AppointmentRow[] =>
  db.prepare("SELECT * FROM appointments ORDER BY created_at DESC").all() as AppointmentRow[];

import type { Role } from "./permissions";
/* users */
export const getUser = (username: string) =>
  db.prepare("SELECT * FROM users WHERE username = ?").get(username) as
    | { id: number; username: string; role: Role; scrypt_hash: string; salt: string; passkey_cred: string | null; passkey_counter: number; failed: number; locked_until: number; session_version?: number | null; admin_lang?: string | null; admin_density?: string | null }
    | undefined;
export const listUsers = () =>
  db.prepare("SELECT username, role, created_at FROM users ORDER BY id").all() as { username: string; role: string; created_at: number }[];
export const createUser = (u: { username: string; role: Role; password: string; passkey?: string }) => {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(u.password, salt, 64).toString("hex");
  db.prepare("INSERT INTO users (username, role, scrypt_hash, salt, passkey_cred) VALUES (?,?,?,?,?)")
    .run(u.username, u.role, hash, salt, u.passkey ?? null);
};
/** Change a staff role. Refuses to demote the last remaining owner (lock-out guard). */
export const setUserRole = (username: string, role: Role, actor: string): { ok: true } | { ok: false; error: string } => {
  const u = getUser(username);
  if (!u) return { ok: false, error: "geen gebruiker" };
  // Ownership is single and seeded — a role change may never create or move the owner.
  if (role === "owner") return { ok: false, error: "eigenaarschap kan niet worden toegewezen via een rolwijziging" };
  if (u.role === "owner") {
    const owners = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='owner'").get() as { n: number };
    if (owners.n <= 1) return { ok: false, error: "dit is de laatste eigenaar — die kan niet worden afgezet" };
  }
  db.prepare("UPDATE users SET role = ? WHERE username = ?").run(role, username);
  logAudit(actor, "user.role", username, `${u.role} → ${role}`);
  return { ok: true };
};
/** Delete a staff account. Refuses to delete the last remaining owner. */
export const deleteUsersAccount = (username: string, actor: string): { ok: true } | { ok: false; error: string } => {
  const u = getUser(username);
  if (!u) return { ok: false, error: "geen gebruiker" };
  if (u.role === "owner") {
    const owners = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='owner'").get() as { n: number };
    if (owners.n <= 1) return { ok: false, error: "de laatste eigenaar kan niet worden verwijderd" };
  }
  db.prepare("DELETE FROM users WHERE username = ?").run(username);
  db.prepare("DELETE FROM passkey_challenges WHERE user_id = ?").run(username);
  logAudit(actor, "user.delete", username);
  return { ok: true };
};
/** Per-administrator back-office language preference (issue #41). Values
 *  outside the known set are stored as-is but read back as the Dutch default. */
export const getAdminLang = (username: string): "nl" | "en" =>
  getUser(username)?.admin_lang === "en" ? "en" : "nl";
export const setAdminLang = (username: string, lang: string): { ok: boolean } => {
  if (!getUser(username)) return { ok: false };
  db.prepare("UPDATE users SET admin_lang = ? WHERE username = ?").run(lang === "en" ? "en" : "nl", username);
  return { ok: true };
};


/* newsletter */
db.exec("CREATE TABLE IF NOT EXISTS newsletter_subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, created_at INTEGER DEFAULT (strftime('%s','now')))");
/** Unsubscribe by address (case-insensitive); false when nobody with that address was on the list. */
export const deleteNewsletterByEmail = (email: string): boolean =>
  db.prepare("DELETE FROM newsletter_subscribers WHERE lower(email) = lower(?)").run(String(email).trim()).changes > 0;

/** Returns false when the e-mail is already on the list (UNIQUE constraint). */
export const addNewsletter = (email: string): boolean => {
  try {
    db.prepare("INSERT INTO newsletter_subscribers (email) VALUES (?)").run(email);
    return true;
  } catch { return false; }
};

/* Newsletter management (admin ▸ Nieuwsbrief). Search is case-insensitive on email. */
export interface NewsletterSubscriber { id: number; email: string; created_at: number }
export const listNewsletterSubscribers = (q?: string): NewsletterSubscriber[] => {
  const needle = String(q ?? "").trim().toLowerCase();
  if (!needle) return db.prepare("SELECT id, email, created_at FROM newsletter_subscribers ORDER BY email COLLATE NOCASE").all() as NewsletterSubscriber[];
  // ESCAPE '\' makes the backslash-escaped % and _ literal — SQLite's LIKE has no default
  // escape character, so without this clause a search for "%" or "_" matched nothing.
  return db.prepare("SELECT id, email, created_at FROM newsletter_subscribers WHERE lower(email) LIKE ? ESCAPE '\\' ORDER BY email COLLATE NOCASE")
    .all(`%${needle.replace(/[%_]/g, (c) => "\\" + c)}%`) as NewsletterSubscriber[];
};
export const countNewsletterSubscribers = (): number =>
  (db.prepare("SELECT COUNT(*) AS n FROM newsletter_subscribers").get() as { n: number }).n;
export const deleteNewsletterSubscriber = (id: number): boolean =>
  db.prepare("DELETE FROM newsletter_subscribers WHERE id = ?").run(id).changes > 0;

/* site settings (key/value) — used for admin-editable things like opening hours */
db.exec("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
export const getSetting = (key: string): string | undefined => {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value;
};
export const setSetting = (key: string, value: string): void => {
  db.prepare("INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
};

/* nieuws (news posts on the public home page, managed at /admin/nieuws) */
db.exec("CREATE TABLE IF NOT EXISTS nieuws (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT DEFAULT '', image_path TEXT, created_at INTEGER DEFAULT (strftime('%s','now')))");
export interface NieuwsPost { id: number; title: string; body: string; image_path: string | null; created_at: number }
export const listNieuws = (limit = 20): NieuwsPost[] =>
  db.prepare("SELECT id, title, body, image_path, created_at FROM nieuws ORDER BY created_at DESC, id DESC LIMIT ?").all(limit) as NieuwsPost[];
/** Insert a news post; returns the new row id so a photo can be attached afterwards (inkoop pattern). */
export const addNieuws = (title: string, body: string, imagePath?: string | null): number => {
  const r = db.prepare("INSERT INTO nieuws (title, body, image_path) VALUES (?,?,?)").run(title, body, imagePath ?? null);
  return Number(r.lastInsertRowid);
};
export const deleteNieuws = (id: number): void => {
  db.prepare("DELETE FROM nieuws WHERE id = ?").run(id);
};

/* CRM: per-entry progress notes + customer address fields.
   The in-memory demo DB may predate these columns, so add them idempotently. */
const addColumnIfMissing = (table: string, column: string) => {
  const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
};
// Next build workers may start together. Serialize schema checks and ALTERs.
db.transaction(() => {
  addColumnIfMissing("inkoop_requests", "address");
  addColumnIfMissing("inkoop_requests", "postcode");
  addColumnIfMissing("appointments", "address");
  addColumnIfMissing("appointments", "postcode");
  for (const column of ["service", "reserved_minutes", "state", "confirmation_sent", "reminder_sent"]) {
    addColumnIfMissing("appointments", column);
  }
  addColumnIfMissing("users", "admin_lang"); // issue #41: per-admin UI language (Dutch default)
  addColumnIfMissing("users", "admin_density"); // issue #24 §6: per-admin table density ("comfortable" default)
}).immediate();
db.exec("CREATE INDEX IF NOT EXISTS idx_appointment_time ON appointments(preferred_date)");

db.exec("CREATE TABLE IF NOT EXISTS entry_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL CHECK(entity IN ('inkoop','afspraak')), entity_id INTEGER NOT NULL, note TEXT NOT NULL, created_at INTEGER DEFAULT (strftime('%s','now')))");
db.exec("CREATE INDEX IF NOT EXISTS idx_entry_notes ON entry_notes(entity, entity_id, created_at DESC)");

export interface EntryNote { id: number; note: string; created_at: number }
export const listEntryNotes = (entity: "inkoop" | "afspraak", entityId: number): EntryNote[] =>
  db.prepare("SELECT id, note, created_at FROM entry_notes WHERE entity = ? AND entity_id = ? ORDER BY created_at DESC, id DESC").all(entity, entityId) as EntryNote[];
export const addEntryNote = (entity: "inkoop" | "afspraak", entityId: number, note: string): void => {
  db.prepare("INSERT INTO entry_notes (entity, entity_id, note) VALUES (?,?,?)").run(entity, entityId, note.slice(0, 2000));
};
export const deleteEntryNote = (id: number): void => {
  db.prepare("DELETE FROM entry_notes WHERE id = ?").run(id);
};

/** Current customer address/postcode stored on an inkoop request or afspraak. */
export const getCustomerInfo = (entity: "inkoop" | "afspraak", entityId: number): { address: string; postcode: string } => {
  const table = entity === "inkoop" ? "inkoop_requests" : "appointments";
  const row = db.prepare(`SELECT address, postcode FROM ${table} WHERE id = ?`).get(entityId) as { address: string | null; postcode: string | null } | undefined;
  return { address: row?.address ?? "", postcode: row?.postcode ?? "" };
};
export const setCustomerInfo = (entity: "inkoop" | "afspraak", entityId: number, address: string, postcode: string): void => {
  const table = entity === "inkoop" ? "inkoop_requests" : "appointments";
  db.prepare(`UPDATE ${table} SET address = ?, postcode = ? WHERE id = ?`).run(address.slice(0, 200), postcode.slice(0, 20), entityId);
};

/** Edit the progress note text itself (the 'Aanpassen' flow on EntryCrm). */
export const updateEntryNote = (id: number, note: string): void => {
  db.prepare("UPDATE entry_notes SET note = ? WHERE id = ?").run(note.slice(0, 2000), id);
};

/** Correct the contact details on an inkoop request (phone/email editable from the inbox). */
export const updateInkoopContact = (id: number, phone: string, email: string): void => {
  db.prepare("UPDATE inkoop_requests SET phone = ?, email = ? WHERE id = ?").run(phone.slice(0, 40), email.slice(0, 120), id);
};

/** Edit an existing news post (title/body; imagePath is the resolved final value — pass the old one to keep it). */
export const updateNieuwsPost = (id: number, title: string, body: string, imagePath: string | null): void => {
  db.prepare("UPDATE nieuws SET title = ?, body = ?, image_path = ? WHERE id = ?").run(title.slice(0, 200), body.slice(0, 5000), imagePath, id);
};

/* ── Issue #28: unified enquiry pipeline (CRM overlay) ─────────────────────
   inkoop_requests en afspraak-aanvragen zijn al de operationele rows; deze laag
   legt er pipeline-status (nieuw → gecontacteerd → wachtend_op_klant →
   geconverteerd/afgesloten), eigenaar-toewijzing en idempotente conversie
   overheen zonder bestaande submissions aan te tasten (LEFT JOIN overlay,
   DEFAULT 'nieuw'). Elke过gang schrijft automatisch een entry_note, dus de
   activity history verschijnt direct in de bestaande CRM-UI (/admin/inkoop,
   /admin/afspraken). */
db.exec(`CREATE TABLE IF NOT EXISTS enquiry_overlay (
  entity TEXT NOT NULL CHECK(entity IN ('inkoop','afspraak')),
  entity_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'nieuw' CHECK(status IN ('nieuw','gecontacteerd','wachtend_op_klant','geconverteerd','afgesloten')),
  owner_username TEXT,
  converted_to TEXT,
  converted_id INTEGER,
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  UNIQUE(entity, entity_id)
)`);

export type EnquiryEntity = "inkoop" | "afspraak";
export const ENQUIRY_STATUSES = ["nieuw", "gecontacteerd", "wachtend_op_klant", "geconverteerd", "afgesloten"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export interface Enquiry {
  source: EnquiryEntity; id: number; name: string; phone: string; email: string;
  topic: string; received_at: number; status: EnquiryStatus;
  owner_username: string | null; converted_to: string | null; converted_id: number | null;
}

const OVERLAY_DEFAULTS = { status: "nieuw" as EnquiryStatus, owner_username: null as string | null, converted_to: null as string | null, converted_id: null as number | null };

function getEnquiryOverlay(entity: EnquiryEntity, entityId: number): { status: EnquiryStatus; owner_username: string | null; converted_to: string | null; converted_id: number | null } {
  const row = db.prepare("SELECT status, owner_username, converted_to, converted_id FROM enquiry_overlay WHERE entity=? AND entity_id=?").get(entity, entityId) as
    { status: string; owner_username: string | null; converted_to: string | null; converted_id: number | null } | undefined;
  return row ? { status: row.status as EnquiryStatus, owner_username: row.owner_username, converted_to: row.converted_to, converted_id: row.converted_id } : { ...OVERLAY_DEFAULTS };
}

function upsertOverlay(entity: EnquiryEntity, entityId: number, patch: { status?: EnquiryStatus; owner_username?: string | null; converted_to?: string | null; converted_id?: number | null }): void {
  const current = getEnquiryOverlay(entity, entityId);
  const next = { ...current, ...patch };
  db.prepare(`INSERT INTO enquiry_overlay (entity, entity_id, status, owner_username, converted_to, converted_id, updated_at)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(entity, entity_id) DO UPDATE SET status=excluded.status, owner_username=excluded.owner_username,
      converted_to=excluded.converted_to, converted_id=excluded.converted_id, updated_at=excluded.updated_at`)
    .run(entity, entityId, next.status, next.owner_username, next.converted_to, next.converted_id, Math.floor(Date.now() / 1000));
}

/** Alle aanvragen (inkoop + afspraak) in één pipeline-lijst, optionaal gefilterd opzoekterm/status. */
export function listEnquiries(filter?: { q?: string; status?: string }): Enquiry[] {
  const where: string[] = [];
  const args: Record<string, string> = {};
  if (filter?.q) {
    const like = `%${filter.q.toLowerCase()}%`;
    args.q = like;
    where.push("(LOWER(name) LIKE @q OR LOWER(phone) LIKE @q OR LOWER(email) LIKE @q OR LOWER(COALESCE(topic,'')) LIKE @q OR LOWER(COALESCE(owner_username,'')) LIKE @q)");
  }
  if (filter?.status && (ENQUIRY_STATUSES as readonly string[]).includes(filter.status)) {
    args.status = filter.status;
    where.push("status = @status");
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  return db.prepare(`
    SELECT * FROM (
      SELECT 'inkoop' AS source, i.id AS id, i.name AS name, i.phone AS phone, i.email AS email, i.kenteken AS topic, i.created_at AS received_at,
             COALESCE(o.status,'nieuw') AS status, o.owner_username AS owner_username, o.converted_to AS converted_to, o.converted_id AS converted_id
      FROM inkoop_requests i
      LEFT JOIN enquiry_overlay o ON o.entity='inkoop' AND o.entity_id=i.id
      UNION ALL
      SELECT 'afspraak' AS source, a.id AS id, a.name AS name, a.phone AS phone, a.email AS email,
             COALESCE(a.service, a.preferred_date, '') AS topic, a.created_at AS received_at,
             COALESCE(o.status,'nieuw') AS status, o.owner_username AS owner_username, o.converted_to AS converted_to, o.converted_id AS converted_id
      FROM appointments a
      LEFT JOIN enquiry_overlay o ON o.entity='afspraak' AND o.entity_id=a.id
    ) combined ${w}
    ORDER BY received_at DESC, id DESC
  `).all(args) as Enquiry[];
}

/** Pipeline-status van één aanvraag (met default 'nieuw' als er nog geen overlay-row is). */
export function getEnquiryStatus(entity: EnquiryEntity, entityId: number): { status: EnquiryStatus; owner_username: string | null; converted_to: string | null; converted_id: number | null } {
  return getEnquiryOverlay(entity, entityId);
}

/** Transition met validatie + automatische activity-note (voor zover actor opgegeven). */
export function setEnquiryStatus(entity: EnquiryEntity, entityId: number, status: string, actor?: string | null): { ok: true; status: EnquiryStatus; old: EnquiryStatus } | { ok: false; error: string } {
  if (!ENQUIRY_STATUSES.includes(status as EnquiryStatus)) return { ok: false as const, error: `status is ongeldig (expected ${ENQUIRY_STATUSES.join(", ")})` };
  const before = getEnquiryOverlay(entity, entityId);
  if (before.status === status) return { ok: true as const, status: status as EnquiryStatus, old: status as EnquiryStatus };
  upsertOverlay(entity, entityId, { status: status as EnquiryStatus });
  if (actor !== undefined) {
    const note = before.status === "nieuw" ? `Status: ${status}` : `Status: ${before.status} → ${status}`;
    addEntryNote(entity, entityId, `${note}${actor ? ` door ${actor}` : ""}`);
  }
  return { ok: true as const, status: status as EnquiryStatus, old: before.status };
}

/** Eigenaar-toewijzing (null = vrijgeven); actor note alleen bij echte wijziging. */
export function setEnquiryOwner(entity: EnquiryEntity, entityId: number, ownerUsername: string | null, actor?: string | null): { ok: true; owner: string | null } | { ok: false; error: string } {
  if (ownerUsername !== null) {
    const user = db.prepare("SELECT username FROM users WHERE username = ?").get(ownerUsername) as { username: string } | undefined;
    if (!user) return { ok: false as const, error: "geen gebruiker gevonden" };
  }
  const before = getEnquiryOverlay(entity, entityId);
  if ((before.owner_username ?? null) === (ownerUsername ?? null)) return { ok: true as const, owner: ownerUsername ?? null };
  upsertOverlay(entity, entityId, { owner_username: ownerUsername });
  if (actor !== undefined) {
    const note = ownerUsername ? `Eigenaar: ${before.owner_username ?? "—"} → ${ownerUsername}` : `Eigenaar vrijgegeven (was ${before.owner_username ?? "—"})`;
    addEntryNote(entity, entityId, `${note}${actor ? ` door ${actor}` : ""}`);
  }
  return { ok: true as const, owner: ownerUsername };
}

/**
   Idempotente conversie van een inkoop-aanvraag naar een afspraak. Turning the
   caller's remark into "customer already has an appointment" is a read, not a write:
   reverse lookups on name/email phone happen outside the request context, so the
   conversion records its target on the overlay for the UI to announce "reeds geconverteerd".
 */
export function convertEnquiryToAppointment(entity: EnquiryEntity, entityId: number, actor?: string | null): { ok: true; id: number; repeated: boolean } | { ok: false; error: string } {
  if (entity !== "inkoop") return { ok: false as const, error: "conversie alleen voor inkoop-aanvragen" };
  const row = db.prepare("SELECT id, name, phone, email FROM inkoop_requests WHERE id = ?").get(entityId) as { id: number; name: string; phone: string; email: string } | undefined;
  if (!row) return { ok: false as const, error: "aanvraag niet gevonden" };
  const existing = getEnquiryOverlay(entity, entityId);
  if (existing.converted_to === "afspraak" && existing.converted_id) {
    return { ok: true as const, id: Number(existing.converted_id), repeated: true };
  }
  const now = Math.floor(Date.now() / 1000);
  let appointmentId: number;
  if (existing.converted_to === null || existing.converted_id === null) {
    const res = db.prepare("INSERT INTO appointments (name, phone, email, notes, created_at) VALUES (?,?,?,?,?)")
      .run(row.name, row.phone, row.email, `afcraag #${entityId} geconverteerd`, now);
    appointmentId = Number(res.lastInsertRowid);
  } else {
    appointmentId = Number(existing.converted_id);
  }
  upsertOverlay(entity, entityId, { status: "geconverteerd", converted_to: "afspraak", converted_id: appointmentId });
  if (actor !== undefined) addEntryNote(entity, entityId, `Conversie: inkoop#${entityId} → afspraak#${appointmentId}${actor ? ` door ${actor}` : ""}`);
  return { ok: true as const, id: appointmentId, repeated: false };
}


/* ── Service & billing module ───────────────────────────────────────────────
   parts_catalog: choose-from list of bike parts (spokes, lights, tires, …).
   service_jobs + service_job_items: repair/APK/work orders per bike; every line
   (part or labor) is qty × unit_price_cents so job totals are one SUM().
   invoices: one draft per job, locked after issue, optionally saved under a customer
   name (or nobody); printable route + mailto action live on the job page. */
db.exec(`CREATE TABLE IF NOT EXISTS parts_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0
)`);
db.exec(`CREATE TABLE IF NOT EXISTS service_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bike_id INTEGER,
  customer_name TEXT,
  description TEXT DEFAULT '',
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS service_job_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('part','labor')),
  part_id INTEGER,
  label TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0
)`);
db.exec(`CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER UNIQUE NOT NULL,
  customer_name TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);

/* Migration (2026-12-22): wettelijk verplichte factuurvelden. Added idempotently so
   existing databases keep their rows while gaining the new columns. */
const INVOICE_EXTRA_COLUMNS: [string, string][] = [
  // Invoice mailing (owner request 2026-12-28): the e-mail address the factuur is sent to.
  // Lives on the draft so it is frozen into the posted snapshot and travels with the document.
  ["customer_email", "TEXT"],
  ["customer_city", "TEXT"],
  ["customer_postcode", "TEXT"],
  ["customer_street", "TEXT"],
  ["customer_house_number", "TEXT"],
  ["customer_addition", "TEXT"],
  ["customer_address", "TEXT"], ["invoice_number", "TEXT"], ["invoice_date", "TEXT"],
  ["issued_at", "INTEGER"], ["issued_snapshot", "TEXT"],
  ["delivery_text", "TEXT"], ["vat_rate", "REAL"],
  ["seller_name", "TEXT"], ["seller_address", "TEXT"], ["kvk_number", "TEXT"], ["btw_id", "TEXT"],
  ["iban", "TEXT"], ["payment_terms", "TEXT"], ["reference", "TEXT"],
];
db.transaction(() => {
  const have = new Set((db.prepare("PRAGMA table_info(invoices)").all() as { name: string }[]).map((c) => c.name));
  for (const [col, type] of INVOICE_EXTRA_COLUMNS) if (!have.has(col)) db.exec(`ALTER TABLE invoices ADD COLUMN ${col} ${type}`);
}).immediate();

/* bikes.hidden — explicit 'verbergen' from /admin/bikes. */
db.transaction(() => {
  const bikeCols = new Set((db.prepare("PRAGMA table_info(bikes)").all() as { name: string }[]).map((c) => c.name));
  if (!bikeCols.has("hidden")) db.exec("ALTER TABLE bikes ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  if (!bikeCols.has("frame_number")) db.exec("ALTER TABLE bikes ADD COLUMN frame_number TEXT NOT NULL DEFAULT ''");
  if (!bikeCols.has("kenteken")) db.exec("ALTER TABLE bikes ADD COLUMN kenteken TEXT NOT NULL DEFAULT ''");
}).immediate();

/* Repair labor rows written by the old bind-order bug in addLaborToJob:
   the entered amount landed in qty while unit_price_cents stayed at 1 (€0,01 per line). */
{
  const bad = db.prepare("SELECT id, qty FROM service_job_items WHERE kind='labor' AND unit_price_cents=1 AND qty>1").all() as { id: number; qty: number }[];
  const fixStmt = db.prepare("UPDATE service_job_items SET qty=1, unit_price_cents=? WHERE id=?");
  for (const r of bad) fixStmt.run(r.qty, r.id);
}

/** The site's configured VAT rate as a multiplication factor (percent setting, 21% fallback). */
const vatFactor = (): number => {
  const raw = getSetting("default_vat_rate");
  const pct = raw != null && /^\d{1,3}(\.\d{1,2})?$/.test(raw.trim()) ? Math.min(100, Math.max(0, Number(raw))) : 21;
  return 1 + pct / 100;
};
export interface CatalogArticleFields { askPrice?: boolean; askDescription?: boolean; buyPriceCents?: number; buyVatIncl?: boolean; stockQty?: number; wholesalerUrl?: string; notitie?: string }
export interface CatalogItem { ask_price: number; ask_description: number; id: number; name: string; price_cents: number; buy_price_cents: number; buy_price_incl_cents: number | null; sale_price_excl_cents: number | null; stock_qty: number; wholesaler_url: string; notitie: string; buy_vat_incl: number }
export const listCatalog = (): CatalogItem[] =>
  db.prepare("SELECT id, name, price_cents, buy_price_cents, buy_price_incl_cents, sale_price_excl_cents, stock_qty, wholesaler_url, notitie, buy_vat_incl, ask_price, ask_description FROM parts_catalog ORDER BY name").all() as CatalogItem[];
/** Article fields are optional everywhere so existing callers (templates, seeds, tests) keep their signatures. */
const cleanArticleFields = (f: CatalogArticleFields) => ({
  buy: f.buyPriceCents != null ? Math.max(0, Math.round(f.buyPriceCents)) : 0,
  // Which side of the VAT the entered buy amount is on — flips the derivation direction.
  vatIncl: f.buyVatIncl === true,
  stock: f.stockQty != null && Number.isFinite(f.stockQty) ? Math.max(0, Math.trunc(f.stockQty)) : 0,
  // Only http(s) links are stored — anything else (javascript:, data:, …) is dropped.
  wholesaler: (() => { const u = (f.wholesalerUrl ?? "").trim().slice(0, 300); return /^https?:\/\//i.test(u) ? u : ""; })(),
  notitie: (f.notitie ?? "").trim().slice(0, 2000),
});
/** Incl/excl amounts are never entered — they are derived from the inputs + the configured VAT rate.
 *  The direction of the buy amount depends on how the article was bought: vatIncl=true means the
 *  entered amount IS incl. (÷factor yields excl.), false means it is excl. (×factor yields incl.). */
const deriveVat = (buyCents: number, saleCents: number, buyVatIncl: boolean) => {
  const factor = vatFactor();
  return buyVatIncl
    ? { buyExcl: Math.max(0, Math.round(buyCents / factor)), buyIncl: Math.max(0, Math.round(buyCents)), saleExcl: Math.max(0, Math.round(saleCents / factor)) }
    : { buyExcl: Math.max(0, Math.round(buyCents)), buyIncl: Math.max(0, Math.round(buyCents * factor)), saleExcl: Math.max(0, Math.round(saleCents / factor)) };
};
export const addCatalogItem = (name: string, priceCents: number, fields: CatalogArticleFields = {}): void => {
  const c = cleanArticleFields(fields);
  const sale = Math.max(0, Math.round(priceCents));
  const v = deriveVat(c.buy, sale, c.vatIncl);
  db.prepare("INSERT INTO parts_catalog (name, price_cents, buy_price_cents, buy_price_incl_cents, sale_price_excl_cents, stock_qty, wholesaler_url, notitie, buy_vat_incl, ask_price, ask_description) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(name.slice(0, 120), sale, v.buyExcl, v.buyIncl, v.saleExcl, c.stock, c.wholesaler, c.notitie, c.vatIncl ? 1 : 0, fields.askPrice ? 1 : 0, fields.askDescription ? 1 : 0);
};
export const deleteCatalogItem = (id: number): void => {
  db.prepare("DELETE FROM parts_catalog WHERE id = ?").run(id);
};
export const updateCatalogItem = (id: number, name: string, priceCents: number, fields: CatalogArticleFields = {}): void => {
  const c = cleanArticleFields(fields);
  const sale = Math.max(0, Math.round(priceCents));
  const v = deriveVat(c.buy, sale, c.vatIncl);
  db.prepare("UPDATE parts_catalog SET name = ?, price_cents = ?, buy_price_cents = ?, buy_price_incl_cents = ?, sale_price_excl_cents = ?, stock_qty = ?, wholesaler_url = ?, notitie = ?, buy_vat_incl = ?, ask_price = ?, ask_description = ? WHERE id = ?")
    .run(name.slice(0, 120), sale, v.buyExcl, v.buyIncl, v.saleExcl, c.stock, c.wholesaler, c.notitie, c.vatIncl ? 1 : 0, fields.askPrice ? 1 : 0, fields.askDescription ? 1 : 0, id);
};

export interface ServiceJobRow { id: number; bike_id: number | null; customer_name: string | null; description: string; created_at: number; status?: number | null }
export const listServiceJobs = (): (ServiceJobRow & { total_cents: number })[] =>
  db.prepare(`SELECT j.*, COALESCE((SELECT SUM(qty*unit_price_cents) FROM service_job_items WHERE job_id = j.id), 0) AS total_cents
              FROM service_jobs j ORDER BY j.created_at DESC, j.id DESC`).all() as (ServiceJobRow & { total_cents: number })[];
export const getServiceJob = (id: number): ServiceJobRow | undefined =>
  db.prepare("SELECT * FROM service_jobs WHERE id = ?").get(id) as ServiceJobRow | undefined;
export const createServiceJob = (bikeId: number | null, customerName: string | null, description: string): number => {
  const info = db.prepare("INSERT INTO service_jobs (bike_id, customer_name, description) VALUES (?,?,?)").run(bikeId, customerName, description.slice(0, 2000));
  return Number(info.lastInsertRowid);
};
db.transaction(() => {
  migrateLedger(db);
  importIssuedInvoices(db);
  // Only permanent document numbers are unique. Drafts may propose the same number.
  db.exec("DROP INDEX IF EXISTS ux_invoices_nonempty_number");
}).immediate();

/* Issue #66: versioned schema migrations. Runs once per installation at boot:
 * pending registry versions apply in order, each inside its own transaction, and
 * PRAGMA user_version records the result. Legacy one-off blocks above stay as they
 * are (idempotent, guarded); new additive changes go into lib/migrate.ts instead. */
migrate(db);
export const deleteServiceJob = (id: number): void => db.transaction(() => {
  if (settled(id)||db.prepare("SELECT 1 FROM invoice_documents WHERE job_id=?").get(id)) return;
  db.prepare("DELETE FROM service_job_items WHERE job_id = ?").run(id);
  db.prepare("DELETE FROM invoices WHERE job_id = ?").run(id);
  db.prepare("DELETE FROM service_jobs WHERE id = ?").run(id);
}).immediate();

export interface ServiceJobItem { id: number; job_id: number; kind: "part" | "labor"; part_id: number | null; label: string | null; qty: number; unit_price_cents: number; part_name: string | null }
export const listJobItems = (jobId: number): ServiceJobItem[] =>
  db.prepare(`SELECT i.*, p.name AS part_name FROM service_job_items i LEFT JOIN parts_catalog p ON p.id = i.part_id WHERE i.job_id = ? ORDER BY i.id`).all(jobId) as ServiceJobItem[];
export const addPartToJob = (jobId: number, partId: number, qty: number, price = "", description = ""): void => {
  const part = db.prepare("SELECT price_cents, ask_price, ask_description FROM parts_catalog WHERE id = ?")
    .get(partId) as Pick<CatalogItem, "price_cents" | "ask_price" | "ask_description"> | undefined;
  if (!part) throw new Error("Onderdeel niet gevonden");
  let cents = part.price_cents;
  if (part.ask_price) {
    const raw = price.trim().replace(",", ".");
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw new Error("Ongeldige prijs");
    cents = Math.round(Number(raw) * 100);
  }
  const label = part.ask_description ? description.trim() : null;
  if (label !== null && (!label || label.length > 200)) throw new Error("Ongeldige omschrijving");
  if (!Number.isSafeInteger(qty) || qty < 1 || !Number.isSafeInteger(cents * qty)) throw new Error("Ongeldig bedrag");
  db.prepare("INSERT INTO service_job_items (job_id, kind, part_id, qty, unit_price_cents, label) VALUES (?,'part',?,?,?,?)")
    .run(jobId, partId, qty, cents, label);
};
export const addLaborToJob = (jobId: number, label: string, amountCents: number): void => {
  db.prepare("INSERT INTO service_job_items (job_id, kind, label, qty, unit_price_cents) VALUES (?,'labor',?,1,?)")
    .run(jobId, label.slice(0, 200), Math.max(0, Math.round(amountCents)));
};
export const deleteJobItem = (id: number): void => {
  db.prepare("DELETE FROM service_job_items WHERE id = ?").run(id);
};
export const jobTotalCents = (jobId: number): number => {
  const row = db.prepare("SELECT COALESCE(SUM(qty*unit_price_cents),0) AS t FROM service_job_items WHERE job_id = ?").get(jobId) as { t: number };
  return Number(row.t);
};

export interface InvoiceRow {
  customer_city?: string | null;
  customer_postcode?: string | null;
  customer_street?: string | null;
  customer_house_number?: string | null;
  customer_addition?: string | null;

  id: number; job_id: number; customer_name: string | null; total_cents: number; created_at: number;
  customer_address: string | null; invoice_number: string | null; invoice_date: string | null;
  delivery_text: string | null; vat_rate: number | null;
  seller_name: string | null; seller_address: string | null; kvk_number: string | null; btw_id: string | null;
  iban: string | null; payment_terms: string | null; reference: string | null;
  customer_email?: string | null;
}
export interface InvoiceFields {
  customer_city?: string | null;
  customer_postcode?: string | null;
  customer_street?: string | null;
  customer_house_number?: string | null;
  customer_addition?: string | null;

  customer_name?: string | null; customer_address?: string | null; invoice_number?: string | null;
  invoice_date?: string | null; delivery_text?: string | null; vat_rate?: number | null;
  seller_name?: string | null; seller_address?: string | null; kvk_number?: string | null; btw_id?: string | null;
  iban?: string | null; payment_terms?: string | null; reference?: string | null;
  customer_email?: string | null;
}
/** Create or edit the factuur of a job. Totals are always recomputed from the job's line items. */
export const saveInvoice = (jobId: number, f: InvoiceFields): InvoiceRow => {
  const total = jobTotalCents(jobId);
  if (!getInvoiceForJob(jobId)) {
    db.prepare(`INSERT INTO invoices (job_id, customer_name, customer_address, customer_city, customer_postcode, customer_street, customer_house_number, customer_addition, invoice_number, invoice_date, delivery_text, vat_rate,
      seller_name, seller_address, kvk_number, btw_id, iban, payment_terms, reference, customer_email, total_cents)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(jobId, f.customer_name ?? null, f.customer_address ?? null,
        f.customer_city ?? null, f.customer_postcode ?? null, f.customer_street ?? null, f.customer_house_number ?? null, f.customer_addition ?? null,
        f.invoice_number ?? null, f.invoice_date ?? null,
        f.delivery_text ?? null, f.vat_rate ?? null, f.seller_name ?? null, f.seller_address ?? null, f.kvk_number ?? null,
        f.btw_id ?? null, f.iban ?? null, f.payment_terms ?? null, f.reference ?? null, f.customer_email ?? null, total);
  } else {
    db.prepare(`UPDATE invoices SET customer_name=?, customer_address=?, customer_city=?, customer_postcode=?, customer_street=?, customer_house_number=?, customer_addition=?, invoice_number=?, invoice_date=?, delivery_text=?, vat_rate=?,
      seller_name=?, seller_address=?, kvk_number=?, btw_id=?, iban=?, payment_terms=?, reference=?, customer_email=?, total_cents=? WHERE job_id=?`)
      .run(f.customer_name ?? null, f.customer_address ?? null,
        f.customer_city ?? null, f.customer_postcode ?? null, f.customer_street ?? null, f.customer_house_number ?? null, f.customer_addition ?? null,
        f.invoice_number ?? null, f.invoice_date ?? null,
        f.delivery_text ?? null, f.vat_rate ?? null, f.seller_name ?? null, f.seller_address ?? null, f.kvk_number ?? null,
        f.btw_id ?? null, f.iban ?? null, f.payment_terms ?? null, f.reference ?? null, f.customer_email ?? null, total, jobId);
  }
  return getInvoiceForJob(jobId)!;
};
export const getInvoiceForJob = (jobId: number): InvoiceRow | undefined =>
  db.prepare("SELECT * FROM invoices WHERE job_id = ?").get(jobId) as InvoiceRow | undefined;
/** Stock follows the sale: issuing a factuur deducts each catalog part's qty on the job once,
 *  a full credit puts them back (lib/invoices.ts post() calls this inside its transaction).
 *  Deduction is clamped at 0 — stock never goes negative. Concept saves, template applications
 *  and legacy imports do not touch stock until the factuur is actually issued. */
export const adjustCatalogStockForJob = (jobId: number, restore: boolean): void => {
  const rows = db.prepare("SELECT part_id, SUM(qty) AS q FROM service_job_items WHERE job_id=? AND kind='part' AND part_id IS NOT NULL GROUP BY part_id").all(jobId) as { part_id: number; q: number }[];
  for (const r of rows) {
    if (restore) db.prepare("UPDATE parts_catalog SET stock_qty = stock_qty + ? WHERE id=?").run(r.q, r.part_id);
    else db.prepare("UPDATE parts_catalog SET stock_qty = MAX(0, stock_qty - ?) WHERE id=?").run(r.q, r.part_id);
  }
};
export const deleteInvoice = (jobId: number): void => {
  db.prepare("DELETE FROM invoices WHERE job_id = ? AND NOT EXISTS (SELECT 1 FROM invoice_documents WHERE job_id = ?)").run(jobId,jobId);
};

/* Seed the parts catalog once so the service form has something to choose from. */
{
  const count = (db.prepare("SELECT COUNT(*) AS n FROM parts_catalog").get() as { n: number }).n;
  if (count === 0) {
    const seed = db.prepare("INSERT INTO parts_catalog (name, price_cents) VALUES (?,?)");
    const parts: [string, number][] = [
      ["Vlakspan (per stuk)", 450], ["Innerband", 2500], ["Band (per stuk)", 8900],
      ["Koplamp (assemblee)", 7500], ["Knipperlicht (set)", 5500], ["Brandstoffilter", 1800],
      ["Luchtfilter", 2400], ["Ketting + tangenten set", 12500], ["Accu", 8900],
      ["Koppeling (kit)", 9800], ["Remblokken (set)", 3500], ["Stuurdemper", 6500],
    ];
    for (const [name, cents] of parts) seed.run(name, cents);
  }
}
/* ── Issue #27: configurable vehicle categories + category-specific spec fields ─────────
   Categories are admin-managed data, not code. Field definitions carry their own type,
   label, unit, options and display order; values live in a side table keyed (bike_id, field_id)
   so archiving a category or field NEVER deletes historical values. Existing bike rows are
   backfilled into the default 'motorcycle' category without data loss. */

export interface VehicleCategoryRow { id: number; slug: string; label: string; sort_order: number; archived: number }
export interface BikeFieldDefRow {
  id: number; category_id: number; field_key: string; label: string;
  type: "text" | "number" | "date" | "boolean" | "select";
  required: number; unit: string; options: string; sort_order: number; active: number;
}

db.exec(`CREATE TABLE IF NOT EXISTS vehicle_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
)`);
db.exec(`CREATE TABLE IF NOT EXISTS bike_category_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES vehicle_categories(id),
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('text','number','date','boolean','select')),
  required INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(category_id, field_key)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS bike_field_values (
  bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
  field_id INTEGER NOT NULL REFERENCES bike_category_fields(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  PRIMARY KEY (bike_id, field_id)
)`);
// Idempotent backfill: every pre-existing bike belongs to the default category.
{
  const cols = new Set((db.prepare("PRAGMA table_info(bikes)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("category_id")) db.exec("ALTER TABLE bikes ADD COLUMN category_id INTEGER REFERENCES vehicle_categories(id)");
  const def = db.prepare("SELECT id FROM vehicle_categories WHERE slug='motorcycle'").get() as { id: number } | undefined;
  if (def) db.prepare("UPDATE bikes SET category_id=? WHERE category_id IS NULL").run(def.id);
}
// Default categories (idempotent). Additional categories are admin-managed from /admin/categories.
{
  const seed = db.prepare("INSERT OR IGNORE INTO vehicle_categories (slug, label) VALUES (?,?)");
  for (const [slug, label] of [["motorcycle","Motorfiets"],["scooter","Scooter"],["ebike","E-bike"],["other","Overig"]] as const) seed.run(slug, label);
}

export const listCategories = (opts: { includeArchived?: boolean } = {}): VehicleCategoryRow[] =>
  opts.includeArchived
    ? (db.prepare("SELECT * FROM vehicle_categories ORDER BY sort_order, id").all() as VehicleCategoryRow[])
    : (db.prepare("SELECT * FROM vehicle_categories WHERE archived=0 ORDER BY sort_order, id").all() as VehicleCategoryRow[]);

export const getDefaultCategoryId = (): number => {
  const row = db.prepare("SELECT id FROM vehicle_categories WHERE slug='motorcycle' AND archived=0").get() as { id: number } | undefined;
  return row?.id ?? 0;
};

export const activeCategories = (): VehicleCategoryRow[] => listCategories();

export const categoryFields = (categoryId: number): BikeFieldDefRow[] =>
  db.prepare("SELECT * FROM bike_category_fields WHERE category_id=? AND active=1 ORDER BY sort_order, id").all(categoryId) as BikeFieldDefRow[];

export const allCategoryFields = (categoryId: number): BikeFieldDefRow[] =>
  db.prepare("SELECT * FROM bike_category_fields WHERE category_id=? ORDER BY sort_order, id").all(categoryId) as BikeFieldDefRow[];

export const findFieldDefinition = (categoryId: number, key: string): BikeFieldDefRow | undefined =>
  db.prepare("SELECT * FROM bike_category_fields WHERE category_id=? AND field_key=? AND active=1").get(categoryId, key) as BikeFieldDefRow | undefined;

/** Validates dynamic field values against the ACTIVE definitions of a category.
 *  Returns an error list (empty = ok). Records absent from the input are skipped —
 *  the caller decides which fields are required by its own form semantics. */
export function validateCategoryFieldValues(categoryId: number, data: Record<string, unknown>): string[] {
  const errors: string[] = [];
  for (const def of categoryFields(categoryId)) {
    const raw = data[def.field_key];
    const present = raw !== undefined && raw !== null && String(raw).trim() !== "";
    if (!present) { if (def.required) errors.push(`${def.label} is required`); continue; }
    if (def.type === "number") { const n = Number(raw); if (!Number.isFinite(n)) errors.push(`${def.label} must be a number`); else if (def.unit === "rpm" && (n < 0 || n > 25000)) errors.push(`${def.label} is out of range`); }
    if (def.type === "select" && !(JSON.parse(def.options || "[]") as unknown[]).map((o) => String(o)).includes(String(raw))) errors.push(`${def.label} has an invalid selection`);
    if (def.type === "date" && raw !== undefined && String(raw).trim() !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) errors.push(`${def.label} must be a date (YYYY-MM-DD)`);
  }
  return errors;
}

/** Stores a dynamic field value for a bike. null clears it (the row is removed, so a
 *  re-activated field starts empty — archiving never leaves stale values behind). */
export function setBikeFieldValue(bikeId: number, fieldKey: string, value: string | null): void {
  const bike = db.prepare("SELECT category_id FROM bikes WHERE id=?").get(bikeId) as { category_id: number | null } | undefined;
  if (!bike?.category_id) return;
  const def = db.prepare("SELECT * FROM bike_category_fields WHERE category_id=? AND field_key=?").get(bike.category_id, fieldKey) as BikeFieldDefRow | undefined;
  if (!def) return;
  if (value === null || String(value).trim() === "") {
    db.prepare("DELETE FROM bike_field_values WHERE bike_id=? AND field_id=?").run(bikeId, def.id);
  } else {
    db.prepare("INSERT INTO bike_field_values (bike_id, field_id, value) VALUES (?,?,?) ON CONFLICT(bike_id, field_id) DO UPDATE SET value=excluded.value").run(bikeId, def.id, String(value).slice(0, 2000));
  }
}

/** All stored dynamic values for a bike keyed by field_key (active definitions only). */
export function getBikeFieldValues(bikeId: number): Record<string, string> {
  const rows = db.prepare("SELECT f.field_key, v.value FROM bike_field_values v JOIN bike_category_fields f ON f.id=v.field_id WHERE v.bike_id=?").all(bikeId) as { field_key: string; value: string }[];
  const out: Record<string, string> = {};
  for (const r of rows) out[r.field_key] = r.value;
  return out;
}

/* ── Admin mutation helpers (issue #27): categories and fields are data, never code.
   Archiving flips a flag; deletion is only allowed while nothing references the row,
   so historical values can never be destroyed by a schema change. ───────────────────── */

export function createCategory(slug: string, label: string, sortOrder: number): { ok?: true; error?: string } {
  if (!/^[a-z0-9-]{1,48}$/.test(slug)) return { error: "Slug mag alleen kleine letters, cijfers en strepen bevatten (1–48 tekens)." };
  if (!label.trim()) return { error: "Label is verplicht." };
  const exists = db.prepare("SELECT id FROM vehicle_categories WHERE slug=?").get(slug);
  if (exists) return { error: "Een category met deze slug bestaat al." };
  db.prepare("INSERT INTO vehicle_categories (slug, label, sort_order, archived) VALUES (?,?,?,0)").run(slug, label.trim(), sortOrder);
  return { ok: true };
}

export function setCategoryArchived(id: number, archived: boolean): { ok?: true; error?: string } {
  if (!db.prepare("SELECT id FROM vehicle_categories WHERE id=?").get(id)) return { error: "Onbekende category." };
  db.prepare("UPDATE vehicle_categories SET archived=? WHERE id=?").run(archived ? 1 : 0, id);
  return { ok: true };
}

export function renameCategory(id: number, sortOrder: number): { ok?: true; error?: string } {
  if (!db.prepare("SELECT id FROM vehicle_categories WHERE id=?").get(id)) return { error: "Onbekende category." };
  db.prepare("UPDATE vehicle_categories SET sort_order=? WHERE id=?").run(sortOrder, id);
  return { ok: true };
}

export function deleteCategory(id: number): { ok?: true; error?: string } {
  const used = (db.prepare("SELECT COUNT(*) n FROM bikes WHERE category_id=?").get(id) as { n: number }).n;
  if (used > 0) return { error: "Category heeft nog bike-records; archiveer in plaats van te verwijderen." };
  const fields = db.prepare("SELECT id FROM bike_category_fields WHERE category_id=? LIMIT 1").get(id);
  if (fields) return { error: "Verwijderen kan alleen wanneer geen velddefinities bestaan. Archiveer de categories eerst." };
  db.prepare("DELETE FROM vehicle_categories WHERE id=?").run(id);
  return { ok: true };
}

export function upsertFieldDefinition(categoryId: number, fieldKey: string, label: string, type: string, required: boolean, unit: string, options: string, sortOrder: number): { ok?: true; error?: string } {
  if (!categoryId) return { error: "Category_id is verplicht." };
  if (!/^[a-z0-9]{1,64}$/.test(fieldKey)) return { error: "Veldkey mag alleen kleine letters en cijfers bevatten (1–64 tekens)." };
  if (!label.trim()) return { error: "Label is verplicht." };
  if (!["text","number","date","boolean","select"].includes(type)) return { error: "Factietype moet text, number, date, boolean of select zijn." };
  let opts = "[]";
  try { const parsed = JSON.parse(options || "[]"); if (!Array.isArray(parsed) || parsed.some((o) => typeof o !== "string")) throw new Error(); opts = JSON.stringify(parsed); }
  catch { return { error: "Opties moeten een JSON-array van strings zijn." }; }
  const clean = { key: fieldKey.trim(), label: label.trim(), type, required: required ? 1 : 0, unit: unit.trim(), options: opts, sort: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0 };
  const existing = db.prepare("SELECT id FROM bike_category_fields WHERE category_id=? AND field_key=?").get(categoryId, clean.key) as { id: number } | undefined;
  if (!existing) {
    const info = db.prepare("INSERT INTO bike_category_fields (category_id, field_key, label, type, required, unit, options, sort_order, active) VALUES (?,?,?,?,?,?,?,?,1)").run(categoryId, clean.key, clean.label, clean.type, clean.required, clean.unit, clean.options, clean.sort);
    return { ok: true };
  }
  db.prepare("UPDATE bike_category_fields SET label=?, type=?, required=?, unit=?, options=?, sort_order=? WHERE id=?").run(clean.label, clean.type, clean.required, clean.unit, clean.options, clean.sort, existing.id);
  db.prepare("UPDATE bike_field_values SET value='' WHERE field_id=?").run(existing.id); // clear stale values on redefinition
  return { ok: true };
}

export function setFieldActive(id: number, active: boolean): { ok?: true; error?: string } {
  if (!db.prepare("SELECT id FROM bike_category_fields WHERE id=?").get(id)) return { error: "Onbekend veld." };
  db.prepare("UPDATE bike_category_fields SET active=? WHERE id=?").run(active ? 1 : 0, id);
  return { ok: true };
}

/** Archives a field without deleting its stored values (history survives re-activation). */
export function archiveField(id: number): { ok?: true; error?: string } {
  if (!db.prepare("SELECT id FROM bike_category_fields WHERE id=?").get(id)) return { error: "Onbekend veld." };
  db.prepare("UPDATE bike_category_fields SET active=0 WHERE id=?").run(id);
  return { ok: true };
}

/** Deletes a field only when it has no stored values. */
export function deleteFieldDefinition(id: number): { ok?: true; error?: string } {
  const used = (db.prepare("SELECT COUNT(*) n FROM bike_field_values WHERE field_id=?").get(id) as { n: number }).n;
  if (used > 0) return { error: "Veld heeft nog opgeslagen waarden; archiveer het in plaats van te verwijderen." };
  db.prepare("DELETE FROM bike_category_fields WHERE id=?").run(id);
  return { ok: true };
}

export function reorderCategories(ids: number[]): { ok?: true; error?: string } {
  if (!ids.length) return { ok: true };
  db.transaction(() => { const next = db.prepare("UPDATE vehicle_categories SET sort_order=? WHERE id=?"); ids.forEach((id, i) => next.run(i, id)); }).immediate();
  return { ok: true };
}

export function deleteOrphanFieldValues(): void {
  db.prepare("DELETE FROM bike_field_values WHERE field_id NOT IN (SELECT id FROM bike_category_fields)").run();
  db.prepare("DELETE FROM bike_category_fields WHERE category_id NOT IN (SELECT id FROM vehicle_categories)").run();
}

/* ── Service packages (issue #26) ────────────────────────────────────────
 * Admin-managed workshop offerings: name, description, duration estimate, price, VAT
 * treatment, visibility and ordering. The public onderhoud page renders published
 * entries only; nothing here is hardcoded. */
export interface ServicePackageRow {
  id: number; name: string; description: string; duration_minutes: number | null;
  price_cents: number; vat_rate: number; published: number; archived: number;
  sort_order: number; checklist_steps: string; suggested_labor_label: string | null;
  suggested_labor_cents: number | null; suggested_part_id: number | null;
}

db.exec(`CREATE TABLE IF NOT EXISTS service_packages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER,
  price_cents INTEGER NOT NULL DEFAULT 0,
  vat_rate REAL NOT NULL DEFAULT 0.21,
  published INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  checklist_steps TEXT NOT NULL DEFAULT '[]',
  suggested_labor_label TEXT,
  suggested_labor_cents INTEGER,
  suggested_part_id INTEGER
)`);
db.exec("CREATE INDEX IF NOT EXISTS idx_service_packages_pub ON service_packages(published, archived, sort_order)");

const MAX_NAME = 120;
const MAX_DESC = 4000; // bounds the stored content on write — storage is per page-load, not per request

function cleanChecklist(steps: unknown): string {
  if (!Array.isArray(steps)) return "[]";
  const arr = steps.map((s) => String(s).trim()).filter((s) => s && s.length <= 200).slice(0, 20);
  return JSON.stringify(arr);
}

/** Validation shared by create and update: name required (trimmed), price non-negative
 *  integer cents, duration positive integer minutes when set, VAT rate within [0,1]. */
function validatePackage(i: { name?: unknown; description?: unknown; duration_minutes?: unknown; price_cents?: unknown; vat_rate?: unknown }): string | null {
  if (i.name !== undefined) {
    const name = String(i.name).trim();
    if (!name) return "Naam is verplicht.";
    if (name.length > MAX_NAME) return `Naam mag maximaal ${MAX_NAME} karakters zijn.`;
  }
  const desc = String(i.description ?? "");
  if (desc.length > MAX_DESC) return `Omschrijving mag maximaal ${MAX_DESC} karakters zijn.`;
  const price = Number(i.price_cents ?? 0);
  if (!Number.isInteger(price) || price < 0) return "Prijs moet een geldig cent-bedrag zijn (0 of meer).";
  const dur = i.duration_minutes == null || String(i.duration_minutes).trim() === "" ? null : Number(i.duration_minutes);
  if (dur !== null && (!Number.isInteger(dur) || dur <= 0 || dur > 10 * 60)) return "Duur moet een positief volledig aantal minuten zijn (max 600).";
  const vat = Number(i.vat_rate ?? 0.21);
  if (!Number.isFinite(vat) || vat < 0 || vat > 1) return "BTW-tarief moet tussen 0 en 1 (als breuk) zijn.";
  return null;
}

export function createPackage(i: {
  name: string; description?: string; duration_minutes?: number | null; price_cents?: number;
  vat_rate?: number; published?: boolean; sort_order?: number; checklist_steps?: unknown;
  suggested_labor_label?: string | null; suggested_labor_cents?: number | null; suggested_part_id?: number | null;
}): { ok?: true; error?: string; id?: number } {
  const err = validatePackage(i);
  if (err) return { error: err };
  const name = String(i.name).trim();
  const description = i.description?.trim() ?? "";
  const duration_minutes = i.duration_minutes === null || i.duration_minutes === undefined ? null : Number(i.duration_minutes);
  const price_cents = Math.max(0, Math.trunc(Number(i.price_cents ?? 0)));
  const vat_rate = Math.min(1, Math.max(0, Number(i.vat_rate ?? 0.21) || 0.21));
  const published = i.published ? 1 : 0;
  const sort_order = Number.isFinite(Number(i.sort_order)) ? Math.trunc(Number(i.sort_order)) : 0;
  const checklist_steps = cleanChecklist(i.checklist_steps);
  const suggested_labor_label = i.suggested_labor_label?.trim() || null;
  const suggested_labor_cents = i.suggested_labor_cents == null ? null : Math.max(0, Math.trunc(Number(i.suggested_labor_cents)));
  const suggested_part_id = i.suggested_part_id === undefined || i.suggested_part_id === null ? null : Number(i.suggested_part_id);

  if (!db.prepare("SELECT id FROM service_packages ORDER BY id DESC LIMIT 1").get()) {
    seedPackageFromCatalog(); // every store gets one sensible package seeded on first use
  }
  const info = db
    .prepare("INSERT INTO service_packages(name, description, duration_minutes, price_cents, vat_rate, published, sort_order, checklist_steps, suggested_labor_label, suggested_labor_cents, suggested_part_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(name, description, duration_minutes, price_cents, vat_rate, published, sort_order, checklist_steps, suggested_labor_label, suggested_labor_cents, suggested_part_id);
  const id = Number(info.lastInsertRowid);
  if (published) setPackagePublished(id, true); // visible listing is derived from the content table, so a draft can't be pre-marked published here
  return { ok: true, id };
}

/** Seed one real package from parts catalog so a fresh store isn't empty; strictly best-effort. */
function seedPackageFromCatalog(): void {
  const row = db.prepare("SELECT name, price_cents FROM parts_catalog ORDER BY rowid LIMIT 1").get() as { name: string; price_cents: number } | undefined;
  if (!row) return;
  db.prepare("INSERT INTO service_packages(name, description, price_cents, duration_minutes, published, checklist_steps) VALUES (?, ?, ?, ?, ?, ?)")
    .run(row.name + " package", `One-off service package for ${row.name} — includes parts and labour at a fixed price. Details to be confirmed before work starts.`, Math.max(0, Math.round(row.price_cents ?? 0)), 60, 0, "[]");
}

export function updatePackage(id: number, i: {
  name?: unknown; description?: unknown; duration_minutes?: unknown; price_cents?: unknown; vat_rate?: unknown; published?: boolean; sort_order?: unknown; checklist_steps?: unknown;
  archived?: boolean; suggested_labor_label?: string | null; suggested_labor_cents?: number | null; suggested_part_id?: number | null;
}): { ok?: true; error?: string } {
  const err = validatePackage(i);
  if (err) return { error: err };
  const sets: string[] = [];
  const vals: unknown[] = [];
  const push = (col: string, v: unknown) => { sets.push(`${col}=?`); vals.push(v); };
  if (i.name !== undefined) push("name", String(i.name).trim());
  if (i.description !== undefined) push("description", String(i.description).trim());
  if (i.duration_minutes !== undefined) push("duration_minutes", i.duration_minutes === null ? null : Number(i.duration_minutes));
  if (i.price_cents !== undefined) push("price_cents", Math.max(0, Math.trunc(Number(i.price_cents))));
  if (i.vat_rate !== undefined && i.vat_rate !== null) push("vat_rate", Math.min(1, Math.max(0, Number(i.vat_rate))));
  if (i.published !== undefined) push("published", !!i.published ? 1 : 0);
  if (i.archived !== undefined) push("archived", !!i.archived ? 1 : 0);
  if (i.sort_order !== undefined && Number.isFinite(Number(i.sort_order))) push("sort_order", Math.trunc(Number(i.sort_order)));
  if (i.checklist_steps !== undefined) push("checklist_steps", cleanChecklist(i.checklist_steps));
  if (i.suggested_labor_label !== undefined) push("suggested_labor_label", i.suggested_labor_label === null ? null : String(i.suggested_labor_label).trim());
  if (i.suggested_labor_cents !== undefined) push("suggested_labor_cents", i.suggested_labor_cents === null ? null : Math.max(0, Math.trunc(Number(i.suggested_labor_cents))));
  if (i.suggested_part_id !== undefined) push("suggested_part_id", i.suggested_part_id === null ? null : Number(i.suggested_part_id));
  if (!sets.length) return { ok: true };
  vals.push(id);
  const res = db.prepare(`UPDATE service_packages SET ${sets.join(", ")} WHERE id=?`).run(...vals);
  if (!res.changes) return { error: "Package niet gevonden." };
  return { ok: true };
}

export function setPackagePublished(id: number, published: boolean): ReturnType<typeof updatePackage> {
  const row = loadPackage(id);
  if (!row) return { error: "Package niet gevonden." };
  const q = db.prepare("UPDATE service_packages SET published=? WHERE id=?").run(published ? 1 : 0, id);
  return q.changes ? { ok: true } : { error: "Package niet gevonden." };
}
export function setPackageArchived(id: number, archived: boolean): ReturnType<typeof updatePackage> {
  return updatePackage(id, { archived: !!archived });
}
export function reorderPackages(ids: number[]): { ok?: true; error?: string } {
  if (!ids.length) return { ok: true };
  db.transaction(() => {
    const next = db.prepare("UPDATE service_packages SET sort_order=? WHERE id=?");
    ids.forEach((id, i) => next.run(i, id));
  }).immediate();
  return { ok: true };
}

export function deletePackage(id: number): { ok?: true; error?: string } {
  // hard delete so the admin package list truly disappears (no archived debris)
  const row = loadPackage(id);
  if (!row) return { error: "Package niet gevonden." };
  const used = db.prepare("SELECT COUNT(*) n FROM service_jobs WHERE description LIKE ?").get("%" + row.name + "%") as { n: number };
  if (used.n > 0) return { error: "Package is gebruikt in één of meer jobs. Verberg het in plaats van te verwijderen." };
  db.prepare("DELETE FROM service_packages WHERE id = ?").run(id);
  return { ok: true };
}

export function packages(): ServicePackageRow[] {
  return db.prepare("SELECT * FROM service_packages WHERE archived=0 ORDER BY sort_order, id").all() as unknown as ServicePackageRow[];
}
export function adminPackages(): ServicePackageRow[] {
  return db.prepare("SELECT * FROM service_packages ORDER BY sort_order, id").all() as unknown as ServicePackageRow[];
}
export function loadPackage(id: number): ServicePackageRow | undefined {
  return db.prepare("SELECT * FROM service_packages WHERE id = (?)").get(id) as unknown as ServicePackageRow | undefined;
}
/** public listing = published, not archived, ordered by sort_order then id */
export function publicPackages(): ServicePackageRow[] {
  return db.prepare("SELECT * FROM service_packages WHERE published=1 AND archived=0 ORDER BY sort_order, id").all() as unknown as ServicePackageRow[];
}

/**
 * REUSE A PACKAGE WHEN CREATING A WORKSHOP JOB: the job starts with a description that
 * names the package, its checklist steps become the job's first notes and any suggested
 * labor/part rows are attached to the new job — one call wires the whole flow up.
 */
export function createServiceJobFromPackage(bikeId: number, packageId: number): number | { error: string } {
  const pkg = loadPackage(packageId);
  if (!pkg || pkg.archived) return { error: "Package niet gevonden." };
  const job = createServiceJob(bikeId, pkg.name, pkg.description);
  const steps = String(pkg.checklist_steps ?? "[]");
  let clean: string[];
  try { const p = JSON.parse(steps); clean = Array.isArray(p) ? p.filter((s: unknown) => typeof s === "string" && s.trim()) : []; } catch { clean = []; }
  db.transaction(() => {
    for (const s of clean.slice(0, 20)) {
      const i = db.prepare("INSERT INTO service_job_items(job_id, kind, qty, unit_price_cents, note, label) VALUES (?, 'line', 1, 0, ?, NULL)")
        .run(job, s.trim().slice(0, 200));
      void i;
    }
    if (pkg.suggested_labor_label && pkg.suggested_labor_cents && pkg.suggested_labor_cents > 0) {
      db.prepare("INSERT INTO service_job_items(job_id, kind, qty, unit_price_cents, note, label) VALUES (?, 'labor', 1, ?, ?, ?)")
        .run(job, Math.round(pkg.suggested_labor_cents / 100) * 100, "Aanbevolen arbeidsduur", pkg.suggested_labor_label);
    }
    if (pkg.suggested_part_id != null && Number(pkg.suggested_part_id) > 0) {
      db.prepare("INSERT INTO service_job_items(job_id, kind, qty, unit_price_cents, note, label, part_id) VALUES (?, 'part', 1, 0, ?, NULL, ?)")
        .run(job, "Deel van aanbevolen onderdeel", Number(pkg.suggested_part_id));
    }
  }).immediate();
  return job;
}

/* ------------------------------------------------------------------ */
/* Issue #42: bilingual content fields (translation overrides)         */
/* ------------------------------------------------------------------ */
/**
 * Rows are keyed by (entity, entity_id, field, lang) and hold ONLY the English
 * text. Dutch stays in the source column, so existing records need no migration,
 * Dutch-only entry remains possible, and no inventory record is ever duplicated.
 * An empty/blank value removes the override so the source text shows through.
 */
db.exec(`CREATE TABLE IF NOT EXISTS translations (
  entity TEXT NOT NULL, entity_id INTEGER NOT NULL, field TEXT NOT NULL, lang TEXT NOT NULL,
  value TEXT NOT NULL, updated_at INTEGER DEFAULT (strftime('%s','now')),
  UNIQUE(entity, entity_id, field, lang)
)`);

export type ContentLang = "nl" | "en";

export function setTranslation(entity: string, entityId: number, field: string, lang: ContentLang, value: string): void {
  const v = (value ?? "").trim();
  if (!v) {
    db.prepare("DELETE FROM translations WHERE entity=? AND entity_id=? AND field=? AND lang=?").run(entity, entityId, field, lang);
  } else {
    db.prepare(`INSERT INTO translations(entity,entity_id,field,lang,value,updated_at) VALUES (?,?,?,?,?,strftime('%s','now'))
      ON CONFLICT(entity,entity_id,field,lang) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`).run(entity, entityId, field, lang, v);
  }
}

export function getTranslation(entity: string, entityId: number, field: string, lang: ContentLang): string | null {
  const row = db.prepare("SELECT value FROM translations WHERE entity=? AND entity_id=? AND field=? AND lang=?").get(entity, entityId, field, lang) as { value: string } | undefined;
  return row?.value ?? null;
}

export function hasTranslation(entity: string, entityId: number, field: string, lang: ContentLang): boolean {
  return getTranslation(entity, entityId, field, lang) !== null;
}

/**
 * The single resolution point for bilingual content (issue #42 fallback policy):
 * Dutch always renders the source column; English renders the override when one
 * exists and otherwise falls back to the Dutch source text — never blank, never
 * machine-translated silently.
 */
export function resolveLocalized(source: string, entity: string, entityId: number, field: string, lang: ContentLang): string {
  if (lang !== "en") return source;
  return getTranslation(entity, entityId, field, "en") ?? source;
}

// ---- Issue #37: homepage content blocks ------------------------------------
/**
 * One generic table backs every owner-managed homepage section (gallery items,
 * testimonials, FAQ entries, the about block, service highlights). `kind` is the
 * discriminator; ordering/visibility are per-block (`sort`, `enabled`). Kept in
 * db.ts next to the other content tables so a fresh install always has the schema.
 */
db.exec(`CREATE TABLE IF NOT EXISTS homepage_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('gallery','testimonial','faq','about','service')),
  title TEXT NOT NULL DEFAULT '',
  body TEXT DEFAULT '',
  image_path TEXT,
  link TEXT DEFAULT '',
  author TEXT DEFAULT '',
  rating INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);

export const BLOCK_KINDS = ["gallery", "testimonial", "faq", "about", "service"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export interface HomepageBlock {
  id: number; kind: BlockKind; title: string; body: string; image_path: string | null;
  link: string; author: string; rating: number | null; sort: number; enabled: number;
  featured: number; created_at: number;
}

/** Enabled blocks grouped per kind, each group ordered by (sort, id) — the public page renders groups in fixed DOM slots and skips empty ones. */
export function listPublicBlocks(): Record<BlockKind, HomepageBlock[]> {
  const rows = db.prepare("SELECT * FROM homepage_blocks WHERE enabled=1 ORDER BY kind, sort ASC, id ASC").all() as HomepageBlock[];
  const out = { gallery: [], testimonial: [], faq: [], about: [], service: [] } as unknown as Record<BlockKind, HomepageBlock[]>;
  for (const r of rows) (out[r.kind] ??= []).push(r);
  return out;
}

/** All blocks (including disabled) for the admin list — same ordering as the public view. */
export function listAllBlocks(): HomepageBlock[] {
  return db.prepare("SELECT * FROM homepage_blocks ORDER BY kind, sort ASC, id ASC").all() as HomepageBlock[];
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function insertHomepageBlock(b: { kind: BlockKind; title: string; body: string; image_path: string | null; link: string; author: string; rating: number | null; sort: number; enabled: number; featured: number }): number {
  const res = db.prepare("INSERT INTO homepage_blocks (kind,title,body,image_path,link,author,rating,sort,enabled,featured) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(b.kind, b.title, b.body, b.image_path, b.link, b.author, b.rating, b.sort, b.enabled, b.featured);
  return Number(res.lastInsertRowid);
}

export function updateHomepageBlock(id: number, b: { title: string; body: string; image_path: string | null; link: string; author: string; rating: number | null; sort: number; enabled: number; featured: number }): void {
  db.prepare("UPDATE homepage_blocks SET title=?, body=?, image_path=?, link=?, author=?, rating=?, sort=?, enabled=?, featured=? WHERE id=?")
    .run(b.title, b.body, b.image_path, b.link, b.author, b.rating, b.sort, b.enabled, b.featured, id);
}

export function deleteHomepageBlock(id: number): void {
  db.prepare("DELETE FROM homepage_blocks WHERE id=?").run(id);
}

export function setBlockEnabled(id: number, enabled: boolean): void {
  db.prepare("UPDATE homepage_blocks SET enabled=? WHERE id=?").run(enabled ? 1 : 0, id);
}

/* ── Issue #23 §2: reusable job templates ────────────────────────────────
 * A template is a named bundle of service_job_items (parts reference the
 * catalogue by id and re-resolve its current price at apply time; labor rows
 * carry their own label/qty/price). Applying a template to a job copies the
 * items into that job inside one transaction. */
db.exec(`CREATE TABLE IF NOT EXISTS job_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  customer_description TEXT NOT NULL DEFAULT '',
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS job_template_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES job_templates(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('part','labor')),
  part_id INTEGER,
  label TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0
)`);

export interface JobTemplateRow { id: number; name: string; customer_description: string }
export interface TemplateItemInput { kind: string; part_id?: unknown; label?: unknown; qty?: unknown; unit_price_cents?: unknown }

export const listJobTemplates = (): (JobTemplateRow & { item_count: number })[] =>
  db.prepare(`SELECT t.id, t.name, t.customer_description,
                      (SELECT COUNT(*) FROM job_template_items i WHERE i.template_id = t.id) AS item_count
               FROM job_templates t ORDER BY t.name COLLATE NOCASE`).all() as any;

export const listTemplateItems = (templateId: number): { id: number; kind: string; part_id: number | null; label: string | null; qty: number; unit_price_cents: number; part_name: string | null }[] =>
  db.prepare(`SELECT i.id, i.kind, i.part_id, i.label, i.qty, i.unit_price_cents,
                      p.name AS part_name
               FROM job_template_items i
               LEFT JOIN parts_catalog p ON p.id = i.part_id
               WHERE i.template_id = ? ORDER BY i.id`).all(templateId) as any;

/** Validate + insert one item into a template. Shared by createJobTemplate (bulk)
 *  and addTemplateItem (single, used by the per-template admin forms). */
function insertTemplateItem(templateId: number, item: TemplateItemInput): void {
  if (item.kind === "part") {
    const part_id = Number(item.part_id);
    if (!Number.isFinite(part_id)) throw new Error("Ongeldig onderdeel");
    const resolved = db.prepare("SELECT id FROM parts_catalog WHERE id = ?").get(part_id) as { id: number } | undefined;
    if (!resolved) throw new Error("Onderdeel niet gevonden");
    const qty = Math.max(1, Math.round(Number(item.qty ?? 1)) || 1);
    db.prepare("INSERT INTO job_template_items (template_id, kind, part_id, qty, unit_price_cents) VALUES (?, 'part', ?, ?, 0)").run(templateId, part_id, qty);
  } else if (item.kind === "labor") {
    const label = String(item.label ?? "").trim();
    if (!label) throw new Error("Arbeiidslabel ontbreekt");
    const qty = Math.max(1, Math.round(Number(item.qty ?? 1)) || 1);
    const unit_price_cents = Math.max(0, Math.round(Number(item.unit_price_cents ?? 0)) || 0);
    db.prepare("INSERT INTO job_template_items (template_id, kind, part_id, label, qty, unit_price_cents) VALUES (?, 'labor', NULL, ?, ?, ?)")
      .run(templateId, label.slice(0, 200), qty, unit_price_cents);
  } else {
    throw new Error(`Onbekend item-type: ${item.kind}`);
  }
}

export const createJobTemplate = (name: string, customer_description: string, items: TemplateItemInput[]): number => {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Templatenaam is verplicht");
  if (!Array.isArray(items)) throw new Error("Onderdelen ontbreken");
  return db.transaction(() => {
    const info = db.prepare("INSERT INTO job_templates (name, customer_description) VALUES (?,?)")
      .run(trimmed.slice(0, 120), (customer_description ?? "").trim().slice(0, 4000));
    const templateId = Number(info.lastInsertRowid);
    for (const item of items) insertTemplateItem(templateId, item);
    return templateId;
  })();
};

export const addTemplateItem = (templateId: number, item: TemplateItemInput): number => {
  let inserted = 0;
  db.transaction(() => { insertTemplateItem(templateId, item); inserted++; }).immediate();
  return inserted;
};

export const deleteTemplateItem = (templateId: number, itemId: number): boolean => {
  const before = db.prepare("SELECT COUNT(*) AS n FROM job_template_items WHERE template_id = ? AND id = ?").get(templateId, itemId) as { n: number };
  if (!before.n) return false;
  db.prepare("DELETE FROM job_template_items WHERE id = ? AND template_id = ?").run(itemId, templateId);
  return true;
};

export const deleteJobTemplate = (id: number): void => {
  db.transaction(() => {
    db.prepare("DELETE FROM job_template_items WHERE template_id = ?").run(id);
    db.prepare("DELETE FROM job_templates WHERE id = ?").run(id);
  }).immediate();
};

export const applyTemplateToJob = (jobId: number, templateId: number): number => {
  const items = listTemplateItems(templateId);
  if (!items.length) throw new Error("Template heeft geen onderdelen");
  return db.transaction(() => {
    let applied = 0;
    for (const item of items) {
      if (item.kind === "part") {
        const row = item.part_id ? db.prepare("SELECT price_cents FROM parts_catalog WHERE id = ?").get(item.part_id) as { price_cents: number } | undefined : undefined;
        if (!row) throw new Error("Onderdeel niet gevonden");
        db.prepare("INSERT INTO service_job_items (job_id, kind, part_id, qty, unit_price_cents) VALUES (?, 'part', ?, ?, ?)")
          .run(jobId, item.part_id, Math.max(1, Math.round(Number(item.qty ?? 1)) || 1), row.price_cents);
        applied++;
      } else {
        const label = (item.label ?? "").trim() || "Labor";
        const qty = Math.max(1, Math.round(Number(item.qty ?? 1)) || 1);
        const unit_price_cents = Math.max(0, Math.round(Number(item.unit_price_cents ?? 0)) || 0);
        db.prepare("INSERT INTO service_job_items (job_id, kind, part_id, label, qty, unit_price_cents) VALUES (?, 'labor', NULL, ?, ?, ?)")
          .run(jobId, label.slice(0, 200), qty, unit_price_cents);
        applied++;
      }
    }
    return applied;
  }).immediate();
};

/* ── Issue #23 §4: configurable job workflow statuses + transition edges ────────────────
   Enforcement follows configuration granularity ("enforce only what is configured"):
     - no statuses defined  → jobs are not status-tracked (default; the UI hides the control)
     - a status has no outgoing edges defined → moves from it are allowed (never block work)
     - edges defined for X   → only those transitions are allowed out of X
   Initial assignment (NULL → any existing status) is always allowed. Deleting a status
   un-tracks jobs holding it (their status becomes NULL); transitions referencing the
   deleted id disappear with it. */

db.exec(`CREATE TABLE IF NOT EXISTS job_statuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  position INTEGER NOT NULL DEFAULT 0
)`);
db.exec(`CREATE TABLE IF NOT EXISTS job_status_transitions (
  from_status_id INTEGER NOT NULL REFERENCES job_statuses(id) ON DELETE CASCADE,
  to_status_id INTEGER NOT NULL REFERENCES job_statuses(id) ON DELETE CASCADE,
  PRIMARY KEY (from_status_id, to_status_id)
)`);
// service_jobs.status is INTEGER-typed and nullable — addColumnIfMissing is TEXT-only.
{
  const cols = (db.prepare("PRAGMA table_info(service_jobs)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("status")) db.exec("ALTER TABLE service_jobs ADD COLUMN status INTEGER REFERENCES job_statuses(id)");
}

export const listJobStatuses = (): { id: number; name: string; position: number }[] =>
  db.prepare("SELECT id, name, position FROM job_statuses ORDER BY position, id").all() as any;

export const createJobStatus = (name: string, position?: number): number => {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) throw new Error("Statusnaam is verplicht.");
  return db.transaction(() => {
    const row = db.prepare("SELECT MAX(position) AS m FROM job_statuses").get() as { m: number | null };
    const given = Number(position);
    const pos = Number.isFinite(given) ? Math.trunc(given) : (Number(row?.m ?? -1) + 1);
    const info = db.prepare("INSERT INTO job_statuses (name, position) VALUES (?, ?)").run(trimmed, pos);
    return Number(info.lastInsertRowid);
  })();
};

export const deleteJobStatus = (id: number): void => {
  db.transaction(() => {
    const jobs = db.prepare("SELECT id FROM service_jobs WHERE status = ?").all(id) as { id: number }[];
    for (const j of jobs) db.prepare("UPDATE service_jobs SET status = NULL WHERE id = ?").run(j.id);
    db.prepare("DELETE FROM job_status_transitions WHERE from_status_id = ? OR to_status_id = ?").run(id, id);
    db.prepare("DELETE FROM job_statuses WHERE id = ?").run(id);
  })();
};

export const listStatusTransitions = (fromId: number): number[] =>
  (db.prepare("SELECT to_status_id FROM job_status_transitions WHERE from_status_id = ? ORDER BY to_status_id").all(fromId) as { to_status_id: number }[]).map((r) => Number(r.to_status_id));

/** Replace the outgoing-edge set of one status. Invalid (non-existent / non-integer) target ids
 *  are rejected before anything is written; an empty list means "no edges" = unconfigured
 *  (= moves from this status are not blocked). */
export const replaceStatusTransitions = (fromId: number, toIds: number[]): void => {
  const cleaned = Array.from(new Set(toIds.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n !== fromId)));
  if (cleaned.length > 0) {
    const existing = db.prepare(`SELECT id FROM job_statuses WHERE id IN (${cleaned.join(",")})`).all() as { id: number }[];
    const have = new Set(existing.map((r) => Number(r.id)));
    if (have.size !== cleaned.length) throw new Error("Ongeldige status-transition-id's");
  }
  db.transaction(() => {
    db.prepare("DELETE FROM job_status_transitions WHERE from_status_id = ?").run(fromId);
    for (const toId of cleaned) db.prepare("INSERT OR IGNORE INTO job_status_transitions (from_status_id, to_status_id) VALUES (?, ?)").run(fromId, toId);
  })();
};

/** Move a job's status. Enforcement follows configuration granularity (see block header):
 *  NULL→any is always allowed; from a status with no outgoing edges everything is allowed;
 *  from a status WITH outgoing edges only those edges are allowed. Unknown name = rejected. */
export const setJobStatus = (jobId: number, statusName: string): void => {
  db.transaction(() => {
    const job = db.prepare("SELECT status FROM service_jobs WHERE id = ?").get(jobId) as { status: number | null } | undefined;
    if (!job) throw new Error("Job niet gevonden");
    const currentId = job.status ?? null;
    const target = db.prepare("SELECT id, name FROM job_statuses WHERE name = ?").get(String(statusName ?? "").trim()) as { id: number; name: string } | undefined;
    if (!target) throw new Error(`Status "${statusName}" is niet geconfigureerd — maak deze eerst onder Statusen`);
    const targetId = Number(target.id);
    if (currentId === targetId) return; // already in that status
    if (currentId !== null) {
      const edges = db.prepare("SELECT to_status_id FROM job_status_transitions WHERE from_status_id = ?").all(currentId) as { to_status_id: number }[];
      if (edges.length > 0) {
        const allowed = new Set(edges.map((e) => Number(e.to_status_id)));
        if (!allowed.has(targetId)) {
          const from = db.prepare("SELECT name FROM job_statuses WHERE id = ?").get(currentId) as { name: string } | undefined;
          throw new Error(`Geen overgang van "${from?.name ?? "?"}" naar "${target.name}" — configureer die eerst onder Statusen`);
        }
      }
    }
    db.prepare("UPDATE service_jobs SET status = ? WHERE id = ?").run(targetId, jobId);
  }).immediate();
};

/* ── Issue #23 §2 (tail): optional custom fields on JOB records ──────────────────────────
   Definitions are data, not code — admins manage them at /admin/job-fields (settings-gated).
   Values live in job_field_values keyed by field_key; the write path mirrors the vehicle-field
   contract exactly: an unknown key is ignored (fail-safe), value length caps at 2000 chars, and
   deleting a definition deletes its stored values so no stale rows linger (re-created keys start
   empty). Required-ness and type validation run through validateJobFieldValues before any write. */

db.exec(`CREATE TABLE IF NOT EXISTS job_field_definitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  field_key TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('text','number','date','boolean','select')),
  required INTEGER NOT NULL DEFAULT 0,
  options TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0
)`);
db.exec(`CREATE TABLE IF NOT EXISTS job_field_values (
  job_id INTEGER NOT NULL REFERENCES service_jobs(id) ON DELETE CASCADE,
  field_id INTEGER NOT NULL REFERENCES job_field_definitions(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  PRIMARY KEY (job_id, field_id)
)`);

export interface JobFieldDefRow {
  id: number; field_key: string; label: string;
  type: "text" | "number" | "date" | "boolean" | "select";
  required: number; options: string; sort_order: number;
}

export const listJobFieldDefs = (): JobFieldDefRow[] =>
  db.prepare("SELECT id, field_key, label, type, required, options, sort_order FROM job_field_definitions ORDER BY sort_order, id").all() as JobFieldDefRow[];

/** Create a field definition. Returns { ok?: true, error?: string } — never throws for
 *  bad input so the admin UI can render the error inline (mirrors createCategory). */
export function createJobFieldDef(input: { key: string; label: string; type: string; required?: boolean; options?: string }): { ok?: true; error?: string } {
  const key = String(input.key ?? "").trim();
  if (!/^[a-z][a-z0-9_]{1,47}$/.test(key)) return { error: "Veldsleutel moet beginnen met een kleine letter en mag alleen letters, cijfers en underscores bevatten (max 48 tekens)." };
  const label = String(input.label ?? "").trim();
  if (!label) return { error: "Label is verplicht." };
  if (label.length > 80) return { error: "Label is te lang (max 80 tekens)." };
  const t = String(input.type ?? "");
  if (!["text", "number", "date", "boolean", "select"].includes(t)) return { error: `Ongeldig veldtype "${t}".` };

  let options = "[]";
  if (t === "select") {
    const raw = String(input.options ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    // sane-limits: at most 20 options, each at most 40 chars, no duplicates
    if (raw.length > 20) return { error: "Maximaal 20 selectieopties per veld." };
    if (raw.some((o) => o.length > 40)) return { error: "Opties mogen max. 40 tekens per optie bevatten." };
    const set = new Set(raw.map((o) => o.toLowerCase()));
    if (set.size !== raw.length) return { error: "Opties mogen niet dubbel zijn." };
    options = JSON.stringify(raw);
  }

  const exists = db.prepare("SELECT id FROM job_field_definitions WHERE field_key=?").get(key);
  if (exists) return { error: `Bestaat al een veld met de sleutel "${key}".` };

  const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order),-1) AS m FROM job_field_definitions").get() as { m: number };
  const pos = Number.isFinite(maxSort?.m) ? Number(maxSort.m) + 1 : 0; // hand-off: sort_order is admin-ordering, not enforced uniqueness
  db.prepare("INSERT INTO job_field_definitions (field_key,label,type,required,options,sort_order) VALUES (?,?,?,?,?,?)")
    .run(key, label, t, input.required ? 1 : 0, options, pos);
  return { ok: true };
}

/** Delete a definition and its stored values. Idempotent-ish: deleting an unknown key is a
 *  no-op (the caller's "remove field" affordances stay safe to retry). */
export function deleteJobFieldDef(key: string): { ok?: true; error?: string } {
  const k = String(key ?? "").trim();
  const def = db.prepare("SELECT id FROM job_field_definitions WHERE field_key=?").get(k) as { id: number } | undefined;
  if (!def) return { error: `Geen veld met de sleutel "${k}" geconfigureerd.` };
  db.transaction(() => {
    db.prepare("DELETE FROM job_field_values WHERE field_id=?").run(def.id);
    db.prepare("DELETE FROM job_field_definitions WHERE id=?").run(def.id);
  })();
  return { ok: true };
 }

/** Validates input against ALL definitions. Returns a list of human-readable errors
 *  (empty = ok). Required fields that are missing/blank are flagged; type coercion mirrors
 *  the vehicle-field validator so behaviour is identical across both field systems. */
export function validateJobFieldValues(data: Record<string, unknown>): string[] {
  const errors: string[] = [];
  for (const def of listJobFieldDefs()) {
    const raw = data[def.field_key];
    const present = raw !== undefined && raw !== null && String(raw).trim() !== "";
    if (!present) {
      if (def.required) errors.push(`${def.label} is required`);
      continue;
    }
    if (def.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors.push(`${def.label} must be a number`);
    }
    if (def.type === "select" && !(JSON.parse(def.options || "[]") as unknown[]).map((o) => String(o)).includes(String(raw))) {
      errors.push(`${def.label} has an invalid selection`);
    }
    if (def.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(raw).trim())) {
      errors.push(`${def.label} must be a date (YYYY-MM-DD)`);
    }
  }
  return errors;
}

/** Write one job's custom field values. Unknown key = ignored (fail-safe, mirrors setBikeFieldValue). */
export function setJobFieldValue(jobId: number, key: string, value: string | null): void {
  const k = String(key ?? "").trim();
  if (!k) return;
  const def = db.prepare("SELECT id FROM job_field_definitions WHERE field_key=?").get(k) as { id: number } | undefined;
  if (!def) return; // unknown key → no-op
  if (value === null || String(value).trim() === "") {
    db.prepare("DELETE FROM job_field_values WHERE job_id=? AND field_id=?").run(jobId, def.id);
  } else {
    db.prepare("INSERT INTO job_field_values (job_id, field_id, value) VALUES (?,?,?) ON CONFLICT(job_id, field_id) DO UPDATE SET value=excluded.value")
      .run(jobId, def.id, String(value).slice(0, 2000));
  }
}

/** All field values for a job keyed by field_key (only keys with active definitions). */
export function getJobFieldValues(jobId: number): Record<string, string> {
  const rows = db.prepare("SELECT d.field_key, v.value FROM job_field_values v JOIN job_field_definitions d ON d.id=v.field_id WHERE v.job_id=?").all(jobId) as { field_key: string; value: string }[];
  const out: Record<string, string> = {};
  for (const r of rows) out[r.field_key] = r.value;
  return out;
}
