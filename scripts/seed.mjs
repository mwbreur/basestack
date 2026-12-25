/**
 * Demo-data seed for MotoSchurink — idempotent (skips rows that already exist).
 * Usage: npm run seed   (then set a unique owner password with scripts/setpassword.mjs)
 */
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(root, "data"), { recursive: true });
const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(root, "data", "motoschurink.db")));
db.pragma("journal_mode = WAL");

const slugify = (make, model, year) =>
  `${make}-${model}-${year}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* ── admin user (owner) ─────────────────────────────────────────────── */
const USER = { username: "eigenaar", password: process.env.BASESTACK_SEED_PASSWORD || crypto.randomBytes(32).toString("base64url") };
if (!db.prepare("SELECT id FROM users WHERE username = ?").get(USER.username)) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(USER.password, salt, 64).toString("hex");
  db.prepare("INSERT INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,?,?,?)")
    .run(USER.username, "owner", hash, salt, null, 0, 0, 0);
  console.log(`created user ${USER.username}; set a unique password with scripts/setpassword.mjs`);
} else console.log("user already exists, skipping");

/* ── bikes ───────────────────────────────────────────────────────────── */
const bikes = [
  { make: "Harley-Davidson", model: "Sportster Street 883", year: 2021, price_cents: 645000, mileage: 12400, engine_cc: 883, power_kw: 40, status: "available", description: "Onderhoudsbeurten altijd bij ons uitgevoerd. APK new, banden nieuw." },
  { make: "Honda", model: "CB500X", year: 2022, price_cents: 595000, mileage: 8900, engine_cc: 471, power_kw: 35, status: "reserved", description: "Praktische allroad-twin, zeer zuinig en betrouwbaar." },
  { make: "Yamaha", model: "MT-07", year: 2020, price_cents: 475000, mileage: 21300, engine_cc: 689, power_kw: 54, status: "sold", description: "Mooie performer, doorgecheckt op dynamo en remmen." },
  { make: "Ducati", model: "Monster 821", year: 2019, price_cents: 720000, mileage: 15600, engine_cc: 821, power_kw: 71, status: "available", description: "Volledig documentatief. Nieuwe banden, recent onderhoud." },
  { make: "Honda", model: "CB125", year: 2023, price_cents: 215000, mileage: 3200, engine_cc: 125, power_kw: 8, status: "available", description: "Nieuwe commuter met factory warranty." },
];
const insBike = db.prepare("INSERT INTO bikes (slug, make, model, year, price_cents, mileage, engine_cc, power_kw, status, description, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
for (const b of bikes) {
  const slug = slugify(b.make, b.model, b.year);
  if (!db.prepare("SELECT id FROM bikes WHERE slug = ?").get(slug)) {
    insBike.run(slug, b.make, b.model, b.year, b.price_cents, b.mileage, b.engine_cc, b.power_kw, b.status, b.description, Date.now());
    console.log(`seeded bike: ${slug}`);
  }
}

/* ── inkoop (trade-in) inbox ──────────────────────────────────────────── */
const inkopen = [
  { name: "Kees de Vries", phone: "06-12345678", email: "kees@example.nl", kenteken: "AB-123-CD", mileage: 45000, notes: "BJ 2015, volledige documentatie, kleine kras op de tank.", status: "nieuw" },
  { name: "Henny B.", phone: "06-98765432", email: "henny@example.nl", kenteken: "XY-987-ZP", mileage: 61000, notes: "Eigenaar wil inruilen; volledige documentatie voorhanden.", status: "beoordeeld" },
];
const insInkoop = db.prepare("INSERT INTO inkoop_requests (name, phone, email, kenteken, mileage, notes, status, created_at) VALUES (?,?,?,?,?,?,?,?)");
for (const r of inkopen) {
  if (!db.prepare("SELECT id FROM inkoop_requests WHERE email = ?").get(r.email)) {
    insInkoop.run(r.name, r.phone, r.email, r.kenteken, r.mileage, r.notes, r.status, Date.now());
    console.log(`seeded inkoop: ${r.kenteken}`);
  }
}

/* ── afspraken (appointment requests) ────────────────────────────────── */
const afspraken = [
  { name: "Willem Bakker", phone: "06-11223344", email: "willem@example.nl", preferred_date: "2026-01-15", notes: "Onderhoud beurt" },
  { name: "Spoiler van der Merwe", phone: "06-55443322", email: "sdmerwe@example.nl", preferred_date: "2026-01-20", notes: "APK keuring + banden wissel" },
];
const insAfs = db.prepare("INSERT INTO appointments (name, phone, email, preferred_date, notes, created_at) VALUES (?,?,?,?,?,?)");
for (const a of afspraken) {
  if (!db.prepare("SELECT id FROM appointments WHERE email = ?").get(a.email)) {
    insAfs.run(a.name, a.phone, a.email, a.preferred_date, a.notes, Date.now());
    console.log(`seeded afspraak: ${a.email}`);
  }
}

console.log("seed done");
