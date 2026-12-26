import fs from "node:fs";
import { Readable } from "node:stream";
import { resolveUpload } from "@/lib/uploads";
import { requirePerm } from "@/lib/auth";
import {
  sanitizeMediaSegments,
  visibilityFor,
  cacheControlFor,
  contentTypeFor,
} from "@/lib/media-serving";

/**
 * Issue #96: serves uploaded photos/thumbs from uploads/ (disk) keyed by the relative
 * path used in mediaUrl()/thumbUrl().
 *
 * - Streams via fs.createReadStream + Readable.toWeb — no full-file Buffer per request,
 *   so concurrent large-image delivery does not pile up heap.
 * - Path segments are decoded and validated exactly once (lib/media-serving), then
 *   resolveUpload() re-checks root containment before anything touches disk.
 * - Public inventory/site media keeps the immutable year-long cache; private customer
 *   uploads (inkoop trade-in photos, any non-allowlisted category) require a staff
 *   session and are served private/no-store so a known path is never public.
 */
export const dynamic = "force-dynamic";

function notFound(): Response {
  return new Response("Niet gevonden", { status: 404 });
}

export async function GET(_req: Request, { params }: { params: Promise<{ rel: string[] }> }) {
  const { rel } = await params;

  // Single decode + traversal validation (rejects "..", encoded variants, separators).
  const segments = sanitizeMediaSegments(rel);
  if (!segments) return notFound();
  const relPath = segments.join("/");

  // Root containment + existence check (lib/uploads.ts) — defence in depth.
  const full = resolveUpload(relPath);
  if (!full) return notFound();

  const visibility = visibilityFor(relPath);
  if (visibility === "private") {
    // Inkoop/trade-in photos belong to the customers area; deny-by-default via requirePerm.
    try {
      await requirePerm("customers");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.startsWith("FORBIDDEN")) return new Response("Geen toegang", { status: 403 });
      return new Response("Niet ingelogd", { status: 401 });
    }
  }

  let size: number;
  try {
    size = fs.statSync(full).size;
  } catch {
    return notFound();
  }

  // Stream from disk — chunks flow through as the client reads; nothing is buffered whole.
  const stream = fs.createReadStream(full);
  stream.on("error", () => stream.destroy()); // race (file removed mid-flight): abort body, never crash
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": contentTypeFor(relPath),
      "Content-Length": String(size),
      "Cache-Control": cacheControlFor(visibility),
    },
  });
}