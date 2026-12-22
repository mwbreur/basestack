import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

/**
 * Image upload pipeline: any accepted file → resized WebP (max 1600px) + 480px thumb,
 * stored under uploads/<subdirectory>/<uuid>.webp. Returns paths relative to uploads/.
 */

const UPLOAD_ROOT = path.join(process.cwd(), "uploads");
const MAX_DIM = 1600;
const THUMB_DIM = 480;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export interface ProcessedUpload { relPath: string; bytes: number }

export async function saveUploadedFile(file: File, sub: string): Promise<ProcessedUpload> {
  if (!ALLOWED.has(file.type)) throw new Error(`Ondersteund type: ${file.type || "onbekend"}`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.byteLength < 1_000) throw new Error("Bestand te klein");
  if (buf.byteLength > 25 * 1024 * 1024) throw new Error("Bestand te groot (max 25MB)");

  const id = crypto.randomBytes(8).toString("hex");
  const dir = path.join(UPLOAD_ROOT, sub);
  fs.mkdirSync(dir, { recursive: true });

  let full = sharp(buf).rotate(); // normalise orientation, then compress
  const meta = await full.metadata();
  if (meta.width && meta.width > MAX_DIM) full = full.resize(MAX_DIM);
  const fullBuf = await full.webp({ quality: 82 }).toBuffer();
  const fullRel = `${sub}/${id}.webp`;
  fs.writeFileSync(path.join(UPLOAD_ROOT, fullRel), fullBuf);

  const thumb = await sharp(buf).rotate().resize(THUMB_DIM, THUMB_DIM, { fit: "cover" }).webp({ quality: 70 }).toBuffer();
  fs.writeFileSync(path.join(UPLOAD_ROOT, sub, `${id}-thumb.webp`), thumb);

  return { relPath: fullRel, bytes: fullBuf.byteLength };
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