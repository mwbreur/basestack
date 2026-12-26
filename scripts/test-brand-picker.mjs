// Regression guard: Huisstijl pick-from-server (2026-12-27). Pure source wiring — the owner must be
// able to adopt an already-uploaded image as logo/favicon/banner, uploads stay possible, invalid
// picks redirect with ?brand=error instead of throwing, and the backdrop scrim no longer paints
// OVER content (the "entire website looks dim" bug).
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const uploads = read("lib/uploads.ts");
const actions = read("app/admin/(app)/settings/actions.ts");
const page = read("app/admin/(app)/settings/page.tsx");
const dicts = read("lib/admin-i18n.ts");
const css = read("app/globals.css");

// 1 — lib/uploads: picker listing (WHOLE tree, readable labels) + tamper guard
assert.match(uploads, /export function listBrandMedia\(\): BrandCandidate\[\]/, "listBrandMedia must export candidates");
assert.match(uploads, /export interface BrandCandidate \{ rel: string; label: string; thumb: string \| null \}/, "candidates carry rel + human label + thumb");
assert.match(uploads, /walk\(UPLOAD_ROOT, 1\)/, "the scan must cover the WHOLE uploads tree, not just site/");
assert.ok(/-thumb\\\.webp\$\/i\.test\(e\.name\)/.test(uploads), "thumbnails must never be candidates");
assert.ok(/-thumb\\\.webp\$\/i\.test\(abs\)/.test(uploads), "isBrandMediaRel must reject thumb targets");
assert.ok(uploads.includes("${id}.meta.json"), "uploads must record the original filename (sidecar)");
assert.match(uploads, /meta\.name/, "labels must prefer the recorded original name");
assert.ok(uploads.includes("abs.startsWith(UPLOAD_ROOT + path.sep)"), "path-traversal guard required before any setSetting");

// 2 — action: perm-gated, validated, never throws
assert.match(actions, /export async function pickBrandMediaAction\(formData: FormData\)/, "pickBrandMediaAction must exist");
const pickBody = actions.slice(actions.indexOf("pickBrandMediaAction"));
assert.ok(pickBody.indexOf('requirePerm("settings")') < pickBody.indexOf("setSetting"), "permission check must precede the write");
assert.ok(pickBody.includes("isBrandMediaRel(rel)"), "the action must validate via isBrandMediaRel");
assert.ok(pickBody.includes("/admin/settings?brand=error"), "invalid picks redirect back with ?brand=error (golden rule b153463)");
assert.ok(/logo: "brand_logo", favicon: "brand_favicon", hero: "brand_hero", footer: "brand_footer"/.test(actions), "all four kinds must map to their setting keys");

// 3 — banner upload/reset clear the picked banner so the two sources never disagree
const bannerIdx = actions.indexOf("uploadBannerAction");
assert.ok(actions.slice(bannerIdx, actions.indexOf("resetBannerAction")).includes('setSetting("brand_hero", "")'), "banner upload must clear brand_hero");
const resetIdx = actions.indexOf("resetBannerAction");
assert.ok(actions.slice(resetIdx, resetIdx + 400).includes('setSetting("brand_hero", "")'), "banner reset must clear brand_hero");

// 4 — page: every part shows VISUAL thumbnails of ALL server images AND an upload form
assert.ok(page.includes("pickBrandMediaAction"), "page must wire the pick action");
assert.ok(page.includes('type="submit" name="file" value={c.rel}'), "each candidate thumbnail must be a submit button carrying its rel");
assert.ok(page.includes("mediaUrl(c.thumb ?? c.rel)"), "candidate cards must render the (thumb)nail image");
assert.ok(page.includes('type="hidden" name="kind"'), "the kind discriminator must ride the form");
assert.ok(page.includes('sp?.brand === "error"'), "the ?brand=error notice must be rendered");
assert.match(page, /const currentHeroRel = isBrandMediaRel\(heroPicked\)/, "hero prefers a valid picked file over hero.webp");
for (const kind of ["logo", "favicon", "hero", "footer"]) {
  assert.ok(page.includes(`kind: "${kind}"`), `picker row for ${kind} must exist`);
}

// 5 — dicts: every brand.* key present in BOTH halves (parity)
const keys = [...dicts.matchAll(/"(brand\.[A-Za-z]+)":/g)].map((m) => m[1]);
assert.ok(keys.length > 0, "brand.* dictionary keys must exist");
for (const k of new Set(keys)) {
  const count = dicts.split(`"${k}":`).length - 1;
  assert.equal(count, 2, `${k} must appear exactly twice (NL + EN half)`);
}

// 6 — scrim hardening: the backdrop veil paints BELOW content now
const veil = css.slice(css.indexOf('body[data-fx-backdrop="subtle"]::after'));
assert.match(veil.slice(0, 300), /z-index: -1/, "backdrop scrim must sit at z-index:-1 (below content)");
assert.ok(!/z-index: 0; pointer-events: none/.test(css.slice(css.indexOf("[data-fx-backdrop")), css.indexOf("[data-fx-backdrop") + 400), "the old over-content veil must be gone");

// 7 — footer actually renders the picked image (public site)
const footer = read("components/Footer.tsx");
assert.match(footer, /getSetting\("brand_footer"\)/, "Footer must read brand_footer");
assert.match(footer, /mediaUrl\(footerImg\)/, "Footer must render the picked image with a prefixed URL");

console.log("test-brand-picker: ALL GOOD");
