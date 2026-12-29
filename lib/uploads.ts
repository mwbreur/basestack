import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

/**
 * Image upload pipeline: any accepted file → resized WebP (max 1600px) + 480px thumb,
 * stored under uploads/<subdirectory>/<uuid>.webp. Returns paths relative to uploads/.
 *
 * Hardening (issue #95):
 *  - BOTH dimensions are bounded by a 1600×1600 box (aspect ratio preserved); previously
 *    only width > MAX_DIM triggered a resize, so tall/narrow images could blow past it.
 *  - A sharp input-pixel limit rejects absurd declared dimensions before decode.
 *  - Metadata/decode failures are caught and re-thrown with context.
 *  - Full + thumbnail are rendered IN MEMORY first; both outputs go to temp paths and
 *    are only published (renamed) once both are complete. Every failure path removes
 *    temp/partial files — a failed upload never leaves an orphaned full image behind.
 *  - At most MAX_CONCURRENT uploads decode/render at the same time.
 */

// UPLOADS_DIR lets tests (and exotic deploys) point the store elsewhere; unset → cwd/uploads.
const UPLOAD_ROOT = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(process.cwd(), "uploads");
const MAX_DIM = 1600;          // bounding box: neither dimension may exceed this
const THUMB_DIM = 480;
const MAX_INPUT_PIXELS = 40_000_000; // ~40 MP — far above normal camera output, far below decode-bomb territory
const MAX_CONCURRENT = 4;      // cap simultaneous decode/encode work (memory bound)
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export interface ProcessedUpload { relPath: string; bytes: number }

// ── tiny concurrency gate ─────────────────────────────────────────────────────────────
let inFlight = 0;
const waiters: Array<() => void> = [];
async function acquireSlot(): Promise<void> {
  if (inFlight >= MAX_CONCURRENT) await new Promise<void>((res) => waiters.push(res));
  inFlight++;
}
function releaseSlot(): void {
  inFlight--;
  waiters.shift()?.();
}

/** Pure render step: decode + validate, produce BOTH outputs in memory. No filesystem I/O. */
async function renderOutputs(buf: Buffer): Promise<{ full: Buffer; thumb: Buffer }> {
  const opts = { limitInputPixels: MAX_INPUT_PIXELS };
  let meta;
  try {
    meta = await sharp(buf, opts).metadata();
  } catch (e) {
    throw new Error(`Ongeldig image-bestand: ${(e as Error).message}`);
  }
  if (!meta.width || !meta.height) throw new Error("Ongeldig image-bestand (afmetingen onbekend)");

  let fullBuf: Buffer;
  try {
    // .rotate() normalises EXIF orientation first, then fit inside the bounding box.
    fullBuf = await sharp(buf, opts).rotate()
      .resize({ width: MAX_DIM, height: MAX_DIM, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
  } catch (e) {
    throw new Error(`Image verwerking mislukt: ${(e as Error).message}`);
  }

  let thumbBuf: Buffer;
  try {
    thumbBuf = await sharp(buf, opts).rotate()
      .resize(THUMB_DIM, THUMB_DIM, { fit: "cover" }).webp({ quality: 70 }).toBuffer();
  } catch (e) {
    throw new Error(`Thumbnail genereren mislukt: ${(e as Error).message}`);
  }

  return { full: fullBuf, thumb: thumbBuf };
}

export async function saveUploadedFile(file: File, sub: string): Promise<ProcessedUpload> {
  const prepared=await preparePhoto(file);
  return prepared(sub);
}

// Decode before entering a synchronous database transaction. The caller can then
// write both renditions to the correct motorcycle folder once the ID is known.
export async function preparePhoto(file:File) {
  if (!ALLOWED.has(file.type)) throw new Error(`Ondersteund type: ${file.type || "onbekend"}`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.byteLength < 1_000) throw new Error("Bestand te klein");
  if (buf.byteLength > 25 * 1024 * 1024) throw new Error("Bestand te groot (max 25MB)");

  await acquireSlot();
  try {
    const {full,thumb}=await renderOutputs(buf);
    const name=file.name;
    return (sub:string)=>writePhoto(sub,full,thumb,name);
  } finally {releaseSlot();}
}
function writePhoto(sub:string,full:Buffer,thumb:Buffer,originalName:string):ProcessedUpload{
  const id = crypto.randomBytes(8).toString("hex");
  const dir = path.join(UPLOAD_ROOT, sub);
  const suffix = crypto.randomBytes(4).toString("hex"); // unique temp names → no clobbering under concurrency
  const fullRel = `${sub}/${id}.webp`;
  const thumbRel = `${sub}/${id}-thumb.webp`;
  const fullTmp = path.join(dir, `${id}.${suffix}.full.tmp`);
  const thumbTmp = path.join(dir, `${id}.${suffix}.thumb.tmp`);
  let publishedFull = false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    // Write temps, then publish atomically via rename (same dir → same filesystem).
    fs.writeFileSync(fullTmp, full);
    fs.writeFileSync(thumbTmp, thumb);
    fs.renameSync(fullTmp, path.join(UPLOAD_ROOT, fullRel));
    publishedFull = true; // from here on a thumb failure must roll the full file back
    fs.renameSync(thumbTmp, path.join(UPLOAD_ROOT, thumbRel));
    // Best-effort sidecar so the Huisstijl picker can show the ORIGINAL filename instead of a hash.
    try {
      const name = sub.startsWith("brand/") ? String(originalName ?? "").trim().slice(0, 120) : "";
      if (name) fs.writeFileSync(path.join(dir, `${id}.meta.json`), JSON.stringify({ name, at: new Date().toISOString() }));
    } catch { /* labels are a nicety — never fail an upload over them */ }
    return { relPath: fullRel, bytes: full.byteLength };
  } catch (e) {
    if (publishedFull) {
      try { fs.rmSync(path.join(UPLOAD_ROOT, fullRel), { force: true }); } catch { /* best effort */ }
    }
    for (const p of [fullTmp, thumbTmp]) {
      try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
    }
    throw e;
  }
}

/** Resolve a relative uploads path for streaming; refuses traversal outside the root. */
export function resolveUpload(rel: string): string | null {
  const full = path.resolve(UPLOAD_ROOT, rel);
  if (!full.startsWith(UPLOAD_ROOT + path.sep) && full !== UPLOAD_ROOT) return null;
  return fs.existsSync(full) ? full : null;
}

export function uploadStat(): { count: number; mb: number } {
  if (!fs.existsSync(UPLOAD_ROOT)) return { count: 0, mb: 0 };
  let count = 0, bytes = 0;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { count++; bytes += fs.statSync(p).size; }
    }
  };
  walk(UPLOAD_ROOT);
  return { count, mb: Math.round((bytes / 1024 / 1024) * 10) / 10 };
}

/* ── Branding picker (Huisstijl, 2026-12-27) ─────────────────────────────────
 * One image directory PER branding slot: logo uploads land in brand/logo, the banner
 * in brand/banner, etc., and each picker row shows ONLY its own category. Bike photos
 * stay in bikes/<id>/, news images in nieuws/, blocks in blocks/ — nothing mixes.
 * Labels: the ORIGINAL filename when recorded at upload time (.meta.json sidecar),
 * else the upload date — hash names like "3e24f79ab92f69a0.webp" help nobody. */
const BRAND_EXT = new Set([".webp", ".png", ".jpg", ".jpeg"]);
const BRAND_MAX = 80; // sane cap so a huge gallery can't drown the picker

/** The uploads/ sub-directory that belongs to each branding kind (form discriminator → dir). */
export const BRAND_DIRS: Readonly<Record<string, string>> = {
  logo: "brand/logo", favicon: "brand/favicon", hero: "brand/banner", footer: "brand/footer",
};

export interface BrandCandidate { rel: string; label: string; thumb: string | null }

/** Images of ONE branding category (newest first) — a picker row never sees other dirs. */
export function listBrandMedia(kind: string): BrandCandidate[] {
  const dirRel = BRAND_DIRS[kind];
  if (!dirRel) return [];
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(path.join(UPLOAD_ROOT, dirRel), { withFileTypes: true }); } catch { return []; }
  const found: { rel: string; label: string; thumb: string | null; mtime: number }[] = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const abs = path.join(UPLOAD_ROOT, dirRel, e.name);
      if (!BRAND_EXT.has(path.extname(e.name).toLowerCase())) continue;
      if (/-thumb\.webp$/i.test(e.name)) continue; // derivatives are never pickable
      let mtime = 0;
      try { mtime = fs.statSync(abs).mtimeMs; } catch { continue; } // vanished mid-scan
      const rel = `${dirRel}/${e.name}`;
      let label = "";
      try {
        const meta = JSON.parse(fs.readFileSync(abs.replace(/\.webp$/, ".meta.json"), "utf8")) as { name?: string };
        if (meta && typeof meta.name === "string" && meta.name.trim()) label = meta.name.trim();
      } catch { /* no sidecar (older uploads) — fall back to the date */ }
      if (!label) {
        const d = new Date(mtime);
        const p2 = (n: number) => String(n).padStart(2, "0");
        label = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
      }
      const thumbRel = rel.replace(/\.webp$/, "-thumb.webp");
      found.push({ rel, label, thumb: fs.existsSync(path.join(UPLOAD_ROOT, thumbRel)) ? thumbRel : null, mtime });
  }
  return found.sort((a, b) => b.mtime - a.mtime).slice(0, BRAND_MAX)
    .map(({ rel, label, thumb }) => ({ rel, label, thumb }));
}

/** True when rel is a real image INSIDE uploads/ — the picker's tamper guard: no traversal,
 * never a raw absolute path or non-image; only existing files. */
export function isBrandMediaRel(rel: string): boolean {
  const clean = String(rel ?? "").trim();
  if (!clean || clean.includes("\0")) return false;
  const abs = path.resolve(UPLOAD_ROOT, clean);
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return false;
  if (!BRAND_EXT.has(path.extname(abs).toLowerCase())) return false;
  if (/-thumb\.webp$/i.test(abs)) return false; // derived thumbnail — not a pick target
  try { return fs.statSync(abs).isFile(); } catch { return false; }
}