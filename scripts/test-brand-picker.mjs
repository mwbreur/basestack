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
const controls = read("components/BrandMediaControls.tsx");
const dicts = read("lib/admin-i18n.ts");
const css = read("app/globals.css");

// 1 — lib/uploads: per-category listing + readable labels + tamper guard
assert.match(uploads, /export const BRAND_DIRS/, "BRAND_DIRS (kind → uploads dir) must be exported");
assert.ok(/logo: "brand\/logo", favicon: "brand\/favicon", hero: "brand\/banner", footer: "brand\/footer"/.test(uploads), "each kind needs its OWN directory");
assert.match(uploads, /export function listBrandMedia\(kind: string\): BrandCandidate\[\]/, "listBrandMedia must be category-scoped");
assert.ok(uploads.includes("BRAND_DIRS[kind]"), "the listing must read exactly the kind's directory");
assert.match(uploads, /export interface BrandCandidate \{ rel: string; label: string; thumb: string \| null \}/, "candidates carry rel + human label + thumb");
assert.ok(/-thumb\\\.webp\$\/i\.test\(e\.name\)/.test(uploads), "thumbnails must never be candidates");
assert.ok(/-thumb\\\.webp\$\/i\.test\(abs\)/.test(uploads), "isBrandMediaRel must reject thumb targets");
assert.ok(uploads.includes("${id}.meta.json"), "uploads must record the original filename (sidecar)");
assert.match(uploads, /meta\.name/, "labels must prefer the recorded original name");
assert.ok(uploads.includes("abs.startsWith(UPLOAD_ROOT + path.sep)"), "path-traversal guard required before any setSetting");
const serving = read("lib/media-serving.ts");
assert.ok(serving.includes('"brand"'), "brand/ must be a PUBLIC media category (logo/favicon/banner are public branding)");

// 2 — action: perm-gated, validated, never throws
assert.match(actions, /export async function pickBrandMediaAction\(formData: FormData\)/, "pickBrandMediaAction must exist");
const pickBody = actions.slice(actions.indexOf("pickBrandMediaAction"));
assert.ok(pickBody.indexOf('requirePerm("settings")') < pickBody.indexOf("setSetting"), "permission check must precede the write");
assert.ok(pickBody.includes("isBrandMediaRel(rel)"), "the action must validate via isBrandMediaRel");
assert.ok(pickBody.includes("/admin/settings?brand=error"), "invalid picks redirect back with ?brand=error (golden rule b153463)");
assert.ok(pickBody.includes("startsWith(`${BRAND_DIRS[kind]}/`)"), "a row may only adopt images from ITS OWN directory (category isolation)");
assert.ok(/logo: "brand_logo", favicon: "brand_favicon", hero: "brand_hero", footer: "brand_footer"/.test(actions), "all four kinds must map to their setting keys");
for (const [kind, dir] of [["logo", "logo"], ["favicon", "favicon"], ["footer", "footer"]]) {
  assert.ok(actions.includes(`saveUploadedFile(file, BRAND_DIRS.${dir})`), `${kind} upload must land in BRAND_DIRS.${dir}`);
}

// 3 — banner: upload lands in brand/banner and BECOMES the pick; reset clears the pick
const bannerIdx = actions.indexOf("uploadBannerAction");
const bannerBody = actions.slice(bannerIdx, actions.indexOf("resetBannerAction"));
assert.ok(bannerBody.includes("saveUploadedFile(file, BRAND_DIRS.hero)"), "banner upload must land in BRAND_DIRS.hero");
assert.ok(bannerBody.includes('setSetting("brand_hero", relPath)'), "a fresh banner upload must become the picked banner (not a dead file)");
const resetIdx = actions.indexOf("resetBannerAction");
assert.ok(actions.slice(resetIdx, resetIdx + 400).includes('setSetting("brand_hero", "")'), "banner reset must clear brand_hero");

// 4 — page: every part shows VISUAL thumbnails of ITS OWN category AND an upload form
assert.ok(page.includes("pickBrandMediaAction"), "page must wire the pick action");
assert.ok(page.includes("deleteBrandMediaAction"), "page must wire the delete action");
assert.ok(page.includes("listBrandMedia(row.kind)"), "each row must list only its own category dir");
assert.ok(page.includes('type="submit" name="file" value={c.rel}'), "each candidate thumbnail must be a submit button carrying its rel");
assert.ok(page.includes("mediaUrl(c.thumb ?? c.rel)"), "candidate cards must render the (thumb)nail image");
assert.ok(page.includes('type="hidden" name="kind"'), "the kind discriminator must ride the form");
assert.ok(page.includes('sp?.brand === "error"'), "the ?brand=error notice must be rendered");
assert.ok(page.includes('sp?.brand === "deleted"'), "the ?brand=deleted confirmation must be rendered");
// 4b — owner request 2026-12-27: instant upload on file pick (no Uploaden button) + delete ✕ per tile
assert.ok(!page.includes('t(lang, "brand.upload")'), "the old Uploaden submit button must be gone");
assert.ok(page.includes("BrandAutoUpload"), "upload rows must use the auto-submit control");
assert.ok(page.includes("BrandDeleteButton"), "every tile must carry a delete ✕");
assert.ok(controls.includes("requestSubmit()"), "picking a file must submit immediately (no button)");
assert.ok(controls.includes("window.confirm(confirmText)"), "delete must confirm before destroying an image");
assert.ok(controls.includes('name="file"'), "the delete form must carry the target rel");
// 4c — delete action: perm-gated, category-isolated, never leaves a dead pick behind
const delIdx = actions.indexOf("deleteBrandMediaAction");
assert.ok(delIdx > -1, "deleteBrandMediaAction must exist");
const delBody = actions.slice(delIdx, delIdx + 1200);
assert.ok(delBody.indexOf('requirePerm("settings")') < delBody.indexOf("unlinkSync"), "permission check must precede the deletion");
assert.ok(delBody.includes("isBrandMediaRel(rel)"), "delete must validate via isBrandMediaRel");
assert.ok(delBody.includes("startsWith(`${BRAND_DIRS[kind]}/`)"), "delete obeys category isolation (own dir only)");
assert.ok(delBody.includes("resolveUpload(rel)"), "the resolved path must stay inside uploads/");
assert.ok(delBody.includes('-thumb.webp'), "the thumbnail derivative must be removed too");
assert.ok(/if \(getSetting\(key\) === rel\) setSetting\(key, ""\)/.test(delBody), "deleting the current pick must clear the slot (no dead link)");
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

// 7 — footer actually renders the picked image (public site).
// Since v0.0.13 the footer resolves branding through resolveBrandingNow() so the wizard's draft
// picks preview live; brand_footer is still read (by lib/preview-branding.ts), so the guard now
// checks both ends of that wiring instead of Footer.tsx calling getSetting directly.
const footer = read("components/Footer.tsx");
const previewBranding = read("lib/preview-branding.ts");
assert.match(footer, /resolveBrandingNow\(\)/, "Footer must resolve branding via resolveBrandingNow (wizard-preview aware)");
assert.match(previewBranding, /"brand_footer"/, "brand_footer must be read by the preview-aware branding resolver");
assert.match(footer, /mediaUrl\(footerImg\)/, "Footer must render the picked image with a prefixed URL");

// 8 — the PUBLIC home actually uses the picked banner (it used to be written but never read).
// v0.0.13+: banner resolution moved into resolveBrandingNow() (wizard-preview aware); brand_hero is
// still read there, so the guard checks both ends of the wiring plus the disk-validation of the pick.
const home = read("app/(public)/page.tsx");
assert.match(home, /resolveBrandingNow\(\)/, "home must resolve branding via resolveBrandingNow (wizard-preview aware)");
assert.match(previewBranding, /"brand_hero"/, "brand_hero must be read by the preview-aware branding resolver");
assert.ok(/fs\.existsSync\(path\.join\(process\.cwd\(\), "uploads", heroPick\)\)/.test(home), "the pick must be validated against disk before use (no dead hero)");

console.log("test-brand-picker: ALL GOOD");
