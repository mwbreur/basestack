// Issue #96: media-route decision guards. Pure-function assertions on lib/media-serving.ts
// (single-decode segment validation, traversal rejection, public/private classification,
// cache-header selection, content types) + static wiring checks so the route handler can
// never silently drift back to buffering or public-caching private uploads. Re-execs itself
// under scripts/ts-register.mjs when the host node lacks native TypeScript type-stripping,
// mirroring scripts/test-storefront-playground.mjs.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = process.cwd();

// ── re-exec under the TS register when this node can't strip types natively ──────────
if (!process.env.BS_TS_REGISTERED && !(process.features?.typescript)) {
  const self = new URL(import.meta.url).pathname;
  try {
    const out = execFileSync(process.execPath, ["--import", "./scripts/ts-register.mjs", self], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, BS_TS_REGISTERED: "1" },
    });
    process.stdout.write(out);
  } catch (e) {
    process.stdout.write(e.stdout ?? "");
    process.stderr.write(e.stderr ?? String(e));
    process.exit(1);
  }
  process.exit(0);
}

const {
  PUBLIC_CATEGORIES,
  cacheControlFor,
  contentTypeFor,
  sanitizeMediaSegments,
  visibilityFor,
} = await import(new URL("../lib/media-serving.ts", import.meta.url).href);

// ── 1. traversal + malformed-segment rejection (decoded exactly once) ────────────────
for (const bad of [
  ["..", "..", "etc"],            // plain dot-dot segments
  ["../.."],                      // separators smuggled inside one segment
  ["%2e%2e"],                     // encoded ".." — decode pass exposes it
  ["%2e%2e%2fetc"],               // encoded "../etc"
  ["..%2f..%2fetc%2fpasswd"],     // mixed encoded separators
  [".", "x.webp"],                // bare "." segment
  [""],                           // empty segment
  [],                             // empty catch-all
  ["a%"],                         // malformed percent-escape
  ["logo\u0000.webp"],            // embedded NUL
  ["log\nin.webp"],               // control character
]) {
  assert.equal(sanitizeMediaSegments(bad), null, `rejected traversal/malformed: ${JSON.stringify(bad)}`);
}
// double-encoded payload must NOT decode twice into something dangerous — one pass only,
// leaving a literal (harmless) filename that resolveUpload still root-checks.
assert.deepEqual(sanitizeMediaSegments(["%252e%252e"]), ["%2e%2e"], "single decode: %252e stays literal");

// ── 2. legitimate segments pass through unchanged ────────────────────────────────────
assert.deepEqual(
  sanitizeMediaSegments(["bikes", "3", "0ba4275e9a6ab1c5.webp"]),
  ["bikes", "3", "0ba4275e9a6ab1c5.webp"],
);
assert.deepEqual(sanitizeMediaSegments(["site%20logo.webp"]), ["site logo.webp"], "spaces survive one decode");
assert.equal(contentTypeFor("x/abc.WEBP"), "image/webp", "extension matching is case-insensitive");

// ── 3. classification: public inventory/site vs private customer/request uploads ─────
const publicPaths = [
  "bikes/1/0ba4275e9a6ab1c5.webp",   // motorcycle photos (acceptance: must stay loadable)
  "bikes/2-thumb.webp",
  "site/logo.webp",                  // branding/favicon uploads
  "blocks/gallery.webp",             // homepage block images
  "nieuws/9f1c2a.webp",              // news images
  "hero.webp",                       // operator-placed root asset
];
for (const p of publicPaths) {
  assert.equal(visibilityFor(p), "public", `${p} classifies as public`);
}
const privatePaths = [
  "inkoop/5/1a2b3c4d.webp",          // trade-in request photos — customer data
  "inkoop/5/1a2b3c4d-thumb.webp",
  "crm/customer/7/portrait.jpg",     // any CRM-shaped path is private by default
  "requests/42/photo.png",           // unknown/future categories default to private
  "secret-stuff/x.webp",
];
for (const p of privatePaths) {
  assert.equal(visibilityFor(p), "private", `${p} classifies as private`);
}
// drift guard: the request-photo category must never be allowlisted public
assert.ok(!PUBLIC_CATEGORIES.includes("inkoop"), "inkoop stays out of PUBLIC_CATEGORIES");

// ── 4. cache headers per class ───────────────────────────────────────────────────────
const pub = cacheControlFor("public");
assert.equal(pub, "public, max-age=31536000, immutable", "public assets: year-long immutable cache");
const priv = cacheControlFor("private");
assert.equal(priv, "private, no-store", "private uploads: private + no-store");
assert.ok(!priv.includes("public") && !priv.includes("immutable"), "private headers never public/immutable");

// ── 5. content types ────────────────────────────────────────────────────────────────
assert.equal(contentTypeFor("a/b.webp"), "image/webp");
assert.equal(contentTypeFor("a/b.jpg"), "image/jpeg");
assert.equal(contentTypeFor("a/b.jpeg"), "image/jpeg");
assert.equal(contentTypeFor("a/b.png"), "image/png");
assert.equal(contentTypeFor("a/b.gif"), "image/gif");
assert.equal(contentTypeFor("a/b.avif"), "image/avif");
assert.equal(contentTypeFor("a/b.pdf"), "application/octet-stream", "unknown ext: octet-stream");
assert.equal(contentTypeFor("noext"), "application/octet-stream");

// ── 6. static wiring: the route streams, validates once, gates private media, and never
//       hardcodes caching back into the handler (drift guard for issue #96) ───────────
const route = readFileSync("app/api/media/[...rel]/route.ts", "utf8");
assert.ok(!/readFileSync\s*\(/.test(route), "route must not buffer whole files with fs.readFileSync");
assert.ok(/createReadStream/.test(route), "route streams via fs.createReadStream");
assert.ok(/sanitizeMediaSegments\(/.test(route), "route validates segments through lib/media-serving");
assert.ok(!/decodeURIComponent\(/.test(route), "route does not decode segments itself — validation owns the single decode pass");
assert.ok(/resolveUpload\(/.test(route), "route keeps the resolveUpload root-containment check");
assert.ok(/requirePerm\(|currentUser\(/.test(route), "private media requires a session (lib/auth guard)");
assert.ok(/cacheControlFor\(visibility\)/.test(route), "Cache-Control comes from the per-class helper");
assert.ok(!/"Cache-Control":\s*"public/.test(route), "no hardcoded public Cache-Control literal in the route");

// mediaUrl() percent-encodes each segment — that is exactly what sanitizeMediaSegments
// decodes once; guard the contract so urls.ts and the route can't drift apart.
const urls = readFileSync("lib/urls.ts", "utf8");
assert.ok(/encodeURIComponent/.test(urls) && /mediaUrl/.test(urls), "mediaUrl still builds percent-encoded media URLs");

console.log("test-media-route: ALL GOOD");