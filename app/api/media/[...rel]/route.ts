import fs from "node:fs";
import path from "node:path";
import { resolveUpload } from "@/lib/uploads";

/**
 * Streams uploaded photos/thumbs from uploads/ (disk), keyed by the relative
 * path used in mediaUrl()/thumbUrl(). Filenames carry a random id, so content
 * is immutable and responses are cached hard.
 */
export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

export async function GET(_req: Request, { params }: { params: Promise<{ rel: string[] }> }) {
  const { rel } = await params;
  const full = resolveUpload(rel.map(decodeURIComponent).join("/"));
  if (!full) return new Response("Niet gevonden", { status: 404 });

  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(full);
  } catch {
    return new Response("Niet gevonden", { status: 404 });
  }
  // serve as ArrayBuffer — avoids Buffer<ArrayBufferLike> vs BodyInit typing friction
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const ext = path.extname(full).toLowerCase();
  return new Response(ab, {
    headers: {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
