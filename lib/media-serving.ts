/**
 * Issue #96: pure decision logic for serving uploads/ over /api/media/[...rel].
 * Deliberately dependency-free (no Next, no fs, no sharp) so scripts/test-media-route.mjs
 * can assert it directly. The route handler stays thin: sanitize -> resolveUpload (root
 * containment + existence, lib/uploads.ts) -> classify -> auth (lib/auth) -> stream.
 */

/**
 * Upload categories whose contents are intentionally public (inventory photos, site
 * branding/logo/favicon, homepage blocks, news images). Filenames carry a random id,
 * so content is immutable and may be cached hard. Anything NOT listed here - e.g.
 * `inkoop/<requestId>` trade-in customer photos, or any future category - defaults to
 * private: knowing the path must never be enough to read it. Root-level files (a single
 * segment, no directory) are operator-placed intentional assets (e.g. hero.webp) and
 * count as public; saveUploadedFile never writes there, so that placement is deliberate.
 */
export const PUBLIC_CATEGORIES: readonly string[] = ["bikes", "site", "blocks", "nieuws", "brand"];

export type MediaVisibility = "public" | "private";

const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** Private media must never be cached by shared caches and must not survive logout. */
const PRIVATE_CACHE_CONTROL = "private, no-store";

const MIME: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

// Characters a sanitized segment must never contain: NUL, C0/C1 control chars, and both
// path separators. Written as escape sequences so this source stays plain ASCII.
const FORBIDDEN_IN_SEGMENT = new RegExp("[\\x00-\\x1f\\x7f/\\\\]");

/**
 * Decode + validate catch-all path segments EXACTLY ONCE. Each segment is run through
 * decodeURIComponent a single time (a malformed escape rejects the whole request); the
 * decoded result must then be a plain name: non-empty, not "." / "..", and free of path
 * separators ("/" or "\"), NUL and control characters - so no encoded variant can smuggle
 * a traversal or an extra directory level past the join. The joined result is still passed
 * through resolveUpload(), which re-checks root containment (defence in depth).
 */
export function sanitizeMediaSegments(raw: readonly string[]): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: string[] = [];
  for (const seg of raw) {
    if (typeof seg !== "string") return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(seg); // exactly one decode pass - never re-decode
    } catch {
      return null; // malformed percent-escape
    }
    if (!decoded || decoded === "." || decoded === "..") return null;
    if (FORBIDDEN_IN_SEGMENT.test(decoded)) return null;
    out.push(decoded);
  }
  return out;
}

/** Public vs private for a sanitized, joined relative uploads path. */
export function visibilityFor(relPath: string): MediaVisibility {
  const parts = relPath.split("/");
  if (parts.length === 1) return "public"; // root-level operator-placed asset
  return PUBLIC_CATEGORIES.includes(parts[0]) ? "public" : "private";
}

/** Cache-Control selection per class: hard immutable caching only for intentional public assets. */
export function cacheControlFor(visibility: MediaVisibility): string {
  return visibility === "public" ? PUBLIC_CACHE_CONTROL : PRIVATE_CACHE_CONTROL;
}

export function contentTypeFor(relPath: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(relPath);
  return (m && MIME["." + m[1].toLowerCase()]) || "application/octet-stream";
}