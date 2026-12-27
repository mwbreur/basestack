// Media integrity check (ops tool, NOT a CI test — needs the live DB).
// Usage: node scripts/check-media-integrity.mjs [dbPath]
// Verifies every image reference stored in the DB actually exists on disk:
// branding settings (brand_logo/favicon/hero/footer), news images, homepage blocks,
// bike galleries, trade-in request photos. Exit 0 = zero dead links, 1 = dead links found.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.argv[2] ?? path.join(process.cwd(), "data", "motoschurink.db");
const UPLOAD_ROOT = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(process.cwd(), "uploads");
const REL_RE = /^[\w-]+\/(?:[\w.-]+\/)?[\w.-]+$/; // uploads-relative: category/file.ext or category/id/file.ext

const db = new Database(dbPath, { readonly: true });
const dead = [];
let checked = 0;

function checkRef(where, value) {
  const v = String(value ?? "").trim();
  if (!v || !REL_RE.test(v)) return; // empty or not an uploads rel (absolute URLs etc.) — skip
  checked++;
  if (!fs.existsSync(path.join(UPLOAD_ROOT, v))) dead.push(`${where} → ${v}`);
}

// 1 — branding settings
for (const key of ["brand_logo", "brand_favicon", "brand_hero", "brand_footer"]) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  checkRef(`settings.${key}`, row?.value);
}

// 2 — every column named path / image_path across all tables (news, blocks, bikes, inkoop, invoices…)
for (const { name: table } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name);
  for (const col of cols.filter((c) => /^(path|image_path|.*_path)$/i.test(c))) {
    let rows;
    try { rows = db.prepare(`SELECT "${col}" AS v FROM "${table}"`).all(); } catch { continue; }
    for (const r of rows) checkRef(`${table}.${col}`, r.v);
  }
}

db.close();
console.log(`checked ${checked} image references against ${UPLOAD_ROOT}`);
if (dead.length) {
  console.log(`DEAD LINKS (${dead.length}):`);
  for (const d of dead) console.log("  " + d);
  process.exit(1);
}
console.log("media-integrity: ALL GOOD — zero dead links");