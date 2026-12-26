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
  if (!ALLOWED.has(file.type)) throw new Error(`Ondersteund type: ${file.type || "onbekend"}`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.byteLength < 1_000) throw new Error("Bestand te klein");
  if (buf.byteLength > 25 * 1024 * 1024) throw new Error("Bestand te groot (max 25MB)");

  await acquireSlot();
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
    // Render BOTH outputs before touching the filesystem: a thumbnail failure here means
    // nothing was ever written (no orphaned full image).
    const { full, thumb } = await renderOutputs(buf);
    // Write temps, then publish atomically via rename (same dir → same filesystem).
    fs.writeFileSync(fullTmp, full);
    fs.writeFileSync(thumbTmp, thumb);
    fs.renameSync(fullTmp, path.join(UPLOAD_ROOT, fullRel));
    publishedFull = true; // from here on a thumb failure must roll the full file back
    fs.renameSync(thumbTmp, path.join(UPLOAD_ROOT, thumbRel));
    return { relPath: fullRel, bytes: full.byteLength };
  } catch (e) {
    if (publishedFull) {
      try { fs.rmSync(path.join(UPLOAD_ROOT, fullRel), { force: true }); } catch { /* best effort */ }
    }
    for (const p of [fullTmp, thumbTmp]) {
      try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
    }
    throw e;
  } finally {
    releaseSlot();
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
 * The owner can adopt an ALREADY uploaded server image as logo/favicon/banner
 * instead of re-uploading the same file. Candidates = non-thumb images under
 * uploads/site plus the root hero.webp (the banner upload target). */
const BRAND_EXT = new Set([".webp", ".png", ".jpg", ".jpeg"]);

/** Relative-to-uploads/ paths of every image selectable in the branding picker, newest first. */
export function listBrandMedia(): string[] {
  const found: { rel: string; mtime: number }[] = [];
  const push = (abs: string, rel: string) => {
    try { found.push({ rel, mtime: fs.statSync(abs).mtimeMs }); } catch { /* vanished mid-scan */ }
  };
  const siteDir = path.join(UPLOAD_ROOT, "site");
  try {
    for (const f of fs.readdirSync(siteDir)) {
      if (f.endsWith("-thumb.webp")) continue; // thumbnails are derivatives, never pickable
      if (!BRAND_EXT.has(path.extname(f).toLowerCase())) continue;
      push(path.join(siteDir, f), `site/${f}`);
    }
  } catch { /* no site dir yet — nothing selectable there */ }
  const hero = path.join(UPLOAD_ROOT, "hero.webp");
  if (fs.existsSync(hero)) push(hero, "hero.webp");
  return found.sort((a, b) => b.mtime - a.mtime).map((f) => f.rel);
}

/** True when rel is a real image INSIDE uploads/ — the picker's tamper guard: no traversal,
 *  no non-image targets, nothing outside the upload root. Used before any setSetting. */
export function isBrandMediaRel(rel: string): boolean {
  const clean = String(rel ?? "").trim();
  if (!clean || clean.includes("\0")) return false;
  const abs = path.resolve(UPLOAD_ROOT, clean);
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return false;
  if (!BRAND_EXT.has(path.extname(abs).toLowerCase())) return false;
  try { return fs.statSync(abs).isFile(); } catch { return false; }
}