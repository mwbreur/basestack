"use server";

import fs from "node:fs";
import { actionRedirect } from "@/lib/actionRedirect";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db";
import { safeAnnouncementHref } from "@/lib/announcement";
import { BRAND_DIRS, isBrandMediaRel, resolveUpload, saveUploadedFile } from "@/lib/uploads";
import { mediaUrl } from "@/lib/urls";
import { MODULES } from "@/lib/modules";
import { STOREFRONT_THEME_KEY, STOREFRONT_THEMES } from "@/lib/storefront-theme";
import { FX_FIELDS, FX_MOTION_OFF_KEY, sanitizeFx } from "@/lib/storefront-playground";
import { publishThemeVars, sanitizeStorefrontThemeId, themeById, onInkSetting } from "@/lib/storefront-themes";
import { LAYOUT_KEYS, WIZARD_CONFIG_KEY, sanitizeItemDisplay, sanitizeLayout, sanitizePalette, sanitizeWizardConfig } from "@/lib/storefront-wizard";

/** Every public page reads through lib/site.ts, so one revalidation makes all changes live. */
function revalidateSite(): void {
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
}

function setIfPresent(formData: FormData, key: string): void {
  const v = String(formData.get(key) ?? "").trim();
  // empty input clears the override → the default value shows again (see lib/site.ts)
  if (v) setSetting(key, v);
  else setSetting(key, "");
}

export async function saveContactAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  // Issue #23 §1: site_tagline / site_city / site_owner / address_country complete the
  // profile surface — lib/site.ts already reads these keys (MotoSchurink fallbacks),
  // they just had no UI until now. Same empty-clears-override convention as before.
  for (const key of ["contact_phone", "contact_whatsapp", "contact_email", "address_street", "address_zip", "address_city", "kvk_number", "btw_id", "site_tagline", "site_city", "site_owner", "address_country"]) {
    setIfPresent(formData, key);
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function saveSocialsAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  for (const key of ["social_instagram", "social_facebook", "social_youtube", "social_tiktok"]) {
    setIfPresent(formData, key);
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Issue #38B: the announcement strip above the public site chrome (components/AnnouncementStrip.tsx). */
export async function saveAnnouncementAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  // unchecked checkbox sends no field at all → deterministic "false" (no setIfPresent ambiguity)
  const enabled = formData.get("announcement_enabled") === "true";
  setSetting("announcement_enabled", enabled ? "true" : "false");
  const text = String(formData.get("announcement_text") ?? "").trim();
  setSetting("announcement_text", text); // empty input clears the override (same convention as the other keys)
  const href = safeAnnouncementHref(String(formData.get("announcement_dest") ?? "")) ?? "";
  setSetting("announcement_dest", href); // invalid/empty → no link on the strip
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Re-open the first-run wizard: clears the self-dismissing `setup_completed` flag so
 * /admin/setup renders again with every current value pre-filled (its inputs read
 * defaultValue={getSetting(...)}); completing it re-sets the flag and returns to /admin.
 * Nothing else keys off setup_completed, so clearing it is safe and fully reversible. */
export async function reopenWizardAction(): Promise<void> {
  await requirePerm("settings");
  setSetting("setup_completed", "");
  revalidatePath("/admin/settings");
  await actionRedirect("/admin/setup");
}

/** Issue #36: homepage header + hero presentation. Radios are validated against the allowed
 * values; text inputs follow the empty-clears-override convention; CTA hrefs are sanitized
 * through safeAnnouncementHref on write so junk never reaches the public anchors. */
export async function savePresentationAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const style = String(formData.get("header_style") ?? "");
  if (["solid", "transparent", "glass"].includes(style)) setSetting("header_style", style);
  const overlay = String(formData.get("hero_overlay") ?? "");
  if (["none", "subtle", "strong"].includes(overlay)) setSetting("hero_overlay", overlay);
  // checkboxes: unchecked sends no field → explicit off, mirroring the announcement convention
  setSetting("header_sticky", formData.get("header_sticky") === "on" ? "on" : "off");
  setSetting("header_scroll_solid", formData.get("header_scroll_solid") === "on" ? "on" : "off");
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  setSetting("hero_title", text("hero_title").slice(0, 140));
  setSetting("hero_subtitle", text("hero_subtitle").slice(0, 220));
  setSetting("hero_cta1_label", text("hero_cta1_label").slice(0, 60));
  setSetting("hero_cta2_label", text("hero_cta2_label").slice(0, 60));
  // invalid or empty → "" which lib/presentation reads as "use the default destination"
  setSetting("hero_cta1_href", safeAnnouncementHref(String(formData.get("hero_cta1_href") ?? "")) ?? "");
  setSetting("hero_cta2_href", safeAnnouncementHref(String(formData.get("hero_cta2_href") ?? "")) ?? "");
  // Trust bar under the showroom hero. The fieldset only renders while the showroom layout is
  // active, so it carries a hidden marker; without it (classic themes) stored trust text is
  // preserved instead of being wiped by absent fields — switching themes back and forth is lossless.
  if (String(formData.get("trust_form") ?? "") === "1") {
    setSetting("trust_enabled", formData.get("trust_enabled") === "on" ? "on" : "off");
    const t80 = (key: string) => String(formData.get(key) ?? "").trim().slice(0, 80);
    setSetting("trust_1", t80("trust_1"));
    setSetting("trust_2", t80("trust_2"));
    setSetting("trust_3", t80("trust_3"));
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Publish a public-only layout; the admin and all merchandising data are untouched. */
export async function saveStorefrontThemeAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const theme = String(formData.get(STOREFRONT_THEME_KEY) ?? "");
  if ((STOREFRONT_THEMES as readonly string[]).includes(theme)) {
    setSetting(STOREFRONT_THEME_KEY, theme);
    // Keep the quick theme picker consistent with the customizer: the palette bridge keys
    // (theme_volt/ink/panel/edge/accent) must follow the layout id, or a later wizard publish
    // leaves a half-applied identity behind (audit 2026-12-26).
    for (const [key, value] of publishThemeVars(theme)) setSetting(key, value);
    revalidateSite();
  }
  await actionRedirect("/admin/settings");
}

/** Owner request 2026-12-28: ONE-CLICK quick themes under Websitethema. A single submit writes the
 *  whole identity in one go — palette bridge keys (so Websitekleuren mirrors the theme), the layout
 *  id, and a coherent header/hero presentation bundle from lib/storefront-themes.ts. Branding assets
 *  are deliberately NOT touched: themes ship clean and the owner adds logo/banner/favicon/footer
 *  later under Huisstijl. Unknown ids are ignored (sanitiser), never thrown (golden rule 3). */
export async function applyQuickThemeAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const themeId = sanitizeStorefrontThemeId(formData.get(STOREFRONT_THEME_KEY));
  const theme = themeId ? themeById(themeId) : undefined;
  if (theme) {
    setSetting(STOREFRONT_THEME_KEY, theme.id);
    for (const [key, value] of publishThemeVars(theme.id)) setSetting(key, value);
    const q = theme.quick;
    setSetting("header_style", q.headerStyle);
    setSetting("hero_overlay", q.heroOverlay);
    setSetting("header_sticky", q.sticky ? "on" : "off");
    // transparent headers always benefit from solidifying on scroll (lib/presentation.ts default-on,
    // written explicitly so the Homepage-presentatie form mirrors reality).
    if (q.headerStyle !== "solid") setSetting("header_scroll_solid", "on");
    revalidateSite();
  }
  await actionRedirect("/admin/settings?theme=applied");
}

export async function saveBrandingAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const name = String(formData.get("site_name") ?? "").trim();
  setSetting("site_name", name); // empty input clears the override → default name returns
  revalidateSite();
  await actionRedirect("/admin/settings");
}

async function readImage(formData: FormData): Promise<File> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return actionRedirect("/admin/settings");
  return file;
}

export async function uploadLogoAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, BRAND_DIRS.logo); // brand/logo — its own category dir
  setSetting("brand_logo", relPath);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function uploadFaviconAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, BRAND_DIRS.favicon); // brand/favicon
  setSetting("brand_favicon", relPath);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function uploadFooterAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, BRAND_DIRS.footer); // brand/footer
  setSetting("brand_footer", relPath);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Banner upload lands in brand/banner and becomes the picked banner (home prefers the pick,
 *  then legacy root hero.webp, then public/banner.jpg — see app/(public)/page.tsx). */
export async function uploadBannerAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, BRAND_DIRS.hero); // brand/banner — same pipeline as every other image (full + thumb + name sidecar)
  setSetting("brand_hero", relPath); // a fresh upload outranks any earlier picker choice
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function resetBannerAction(): Promise<void> {
  await requirePerm("settings");
  const p = path.join(process.cwd(), "uploads", "hero.webp");
  if (fs.existsSync(p)) fs.unlinkSync(p);
  setSetting("brand_hero", ""); // the picked banner is part of "custom" too — reset clears both sources
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Wizard step 2 upload (owner request 2026-12-29): stores a file in its category dir but does NOT
 *  publish the pick — the SELECTION rides the wizard's draft state + preview cookie in realtime and
 *  only becomes public via saveStorefrontWizardAction. Returns the rel + thumb URL so the client can
 *  append the new candidate to the picker row instantly. Direct-invoked from the client component
 *  (server action as RPC), hence a serializable return value instead of an actionRedirect. */
export async function uploadWizardAssetAction(formData: FormData): Promise<{ ok: boolean; rel?: string; thumb?: string; error?: string }> {
  await requirePerm("settings");
  const kind = String(formData.get("kind") ?? "");
  const dir = BRAND_DIRS[kind];
  const file = formData.get("file");
  if (!dir || !(file instanceof File) || file.size === 0) return { ok: false, error: "invalid-input" };
  try {
    const { relPath } = await saveUploadedFile(file, dir); // same pipeline as Huisstijl (full + thumb + sidecar)
    return { ok: true, rel: relPath, thumb: mediaUrl(relPath) };
  } catch {
    return { ok: false, error: "upload-failed" };
  }
}

/** Step-2 image picks → settings keys at publish time. Field name → key → allowed category dir;
 *  each rel is validated exactly like the Huisstijl picker (category isolation + on-disk check), so
 *  a tampered form can never write an arbitrary path into a branding key. Empty pick = leave alone. */
const WIZARD_ASSET_FIELDS: readonly (readonly [string, string, string])[] = [
  ["asset_logo", "brand_logo", "logo"],
  ["asset_favicon", "brand_favicon", "favicon"],
  ["asset_hero", "brand_hero", "hero"],
  ["asset_footer", "brand_footer", "footer"],
];

/** Huisstijl picker: adopt an already-uploaded server image as logo/favicon/banner. The owner
 *  could only ever upload before — files already on the server were unreachable (and with the
 *  playground retired there was no other surface). Never throws: tampered or missing input
 *  redirects back with ?brand=error (golden rule b153463). */
const BRAND_PICK_KEYS: Record<string, string> = { logo: "brand_logo", favicon: "brand_favicon", hero: "brand_hero", footer: "brand_footer" };

export async function pickBrandMediaAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const kind = String(formData.get("kind") ?? "");
  const key = BRAND_PICK_KEYS[kind];
  const rel = String(formData.get("file") ?? "").trim();
  // Category isolation: a row may only adopt images from ITS OWN directory — bike photos and
  // news images can't be submitted into the logo slot by tampering with the form.
  if (!key || !rel.startsWith(`${BRAND_DIRS[kind]}/`) || !isBrandMediaRel(rel)) {
    await actionRedirect("/admin/settings?brand=error");
    return;
  }
  setSetting(key, rel);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Huisstijl delete: removes ONE image from its own category directory (plus its -thumb.webp
 *  derivative and .meta.json sidecar). Deleting the currently-picked image clears that slot,
 *  so a deleted file can never linger as a dead reference. Same isolation rules as the pick —
 *  tampered or foreign rels redirect back with ?brand=error (golden rule b153463). */
export async function deleteBrandMediaAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const kind = String(formData.get("kind") ?? "");
  const key = BRAND_PICK_KEYS[kind];
  const rel = String(formData.get("file") ?? "").trim();
  if (!key || !rel.startsWith(`${BRAND_DIRS[kind]}/`) || !isBrandMediaRel(rel)) {
    await actionRedirect("/admin/settings?brand=error");
    return;
  }
  const abs = resolveUpload(rel); // exists AND inside uploads/ — traversal impossible
  if (!abs) {
    await actionRedirect("/admin/settings?brand=error");
    return;
  }
  const base = abs.replace(/\.[^.]+$/, ""); // strip extension → sibling thumb + sidecar names
  for (const p of [abs, `${base}-thumb.webp`, `${base}.meta.json`]) {
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* already gone — delete is idempotent */ }
  }
  if (getSetting(key) === rel) setSetting(key, ""); // never leave a dead pick behind
  revalidateSite();
  await actionRedirect("/admin/settings?brand=deleted");
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function saveColorsAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  for (const key of ["theme_volt", "theme_ink", "theme_panel", "theme_edge"]) {
    const v = String(formData.get(key) ?? "").trim().toLowerCase();
    if (HEX.test(v)) setSetting(key, v);
    else setSetting(key, ""); // invalid/empty → fall back to the shipped theme
  }
  // Sixth bridge key: a hand-picked LIGHT ink must flip headline/body text dark, or the site goes
  // white-on-white; garbage/empty ink → "" → shipped white default returns.
  setSetting("theme_onink", onInkSetting(String(formData.get("theme_ink") ?? "").trim().toLowerCase()));
  revalidateSite();
  await actionRedirect("/admin/settings");
}

const CURRENCY_RE = /^[A-Z]{3}$/;

/** Issue #23 slice 1: currency is a runtime setting — lib/format.ts resolves it per render,
 * so changing it here applies immediately everywhere money is shown (no restart, no rebuild). */
export async function saveCurrencyAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const code = String(formData.get("currency_code") ?? "").toUpperCase().trim();
  if (CURRENCY_RE.test(code)) setSetting("currency_code", code);
  else setSetting("currency_code", ""); // empty/invalid → fall back to the shipped default (EUR)
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/**
 * Issue #23 §1: business defaults that pre-fill the invoice-creation form on a fresh
 * installation. Contract for consumers (invoice form / ledger slices, which live in
 * files owned by other agents): read via getSetting and treat ""/unset as "no override" —
 *   vat:      const v = getSetting("default_vat_rate"); valid = v && /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100 → Number(v), else 21
 *   prefix:   (getSetting("invoice_number_prefix") ?? "").trim() || "F-"   (prepended to generated numbers)
 *   terms:    ["14","30","60"].includes(getSetting("default_payment_terms") ?? "") → e.g. `${terms} dagen`, else ""
 */
export async function saveBusinessDefaultsAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  // VAT rate: percent, 0–100 with at most 2 decimals (the input steps by 0.1); invalid/empty clears the override
  const vat = String(formData.get("default_vat_rate") ?? "").trim();
  if (/^\d{1,3}(\.\d{1,2})?$/.test(vat) && Number(vat) <= 100) setSetting("default_vat_rate", String(Number(vat)));
  else setSetting("default_vat_rate", "");
  // Invoice number prefix: free text, trimmed, capped; empty clears (generator falls back to "F-"/"C-")
  const prefix = String(formData.get("invoice_number_prefix") ?? "").trim().slice(0, 12);
  setSetting("invoice_number_prefix", prefix);
  // Payment terms: fixed choice — anything else clears the override
  const terms = String(formData.get("default_payment_terms") ?? "").trim();
  if (["14", "30", "60"].includes(terms)) setSetting("default_payment_terms", terms);
  else setSetting("default_payment_terms", "");
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/**
 * Issue #23 §1: module toggles. Stores a comma-separated list of disabled modules under
 * `modules_disabled` (empty = everything enabled). Components hide themselves via the
 * exported helper isModuleDisabled() in lib/modules.ts — same per-call settings read as
 * lib/format.ts, so a toggle applies on the very next request without a restart.
 */
export async function saveModulesAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const disabled = MODULES.filter((m) => formData.get(m) === "true");
  setSetting("modules_disabled", disabled.join(",")); // unchecked = not in the list = enabled
  revalidateSite();
  await actionRedirect("/admin/settings");
}

// saveStorefrontFxAction / resetStorefrontFxAction (Issue #91 playground) removed 2026-12-26:
// the owner retired the playground UI; the wizard's publish/reset covers the same fx_* keys and
// app/layout.tsx still consumes them. The fx storage layer (lib/storefront-playground.ts, FX_FIELDS,
// sanitizeFx) stays — it is the single storage both entry points wrote to.

/** Storefront Appearance Customizer — the guided wizard's single publish action. One form posts
 * every draft value; each field is validated here against its allowed set (garbage falls back to
 * defaults, never throws). Effects ride the SAME fx_* keys as the playground (one storage, two
 * entry points); structure rides the layout_* keys rendered by app/layout.tsx <body> attributes. */
export async function saveStorefrontWizardAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  // Step 4 — effects (same sanitizeFx validation path the playground action used before it was removed).
  const raw: Record<string, string | undefined> = {};
  for (const f of FX_FIELDS) raw[f.key] = formData.get(f.key)?.toString();
  const effects = sanitizeFx(raw);
  const effectValues = effects as unknown as Record<string, string | number>;
  for (const f of FX_FIELDS) setSetting(f.key, String(effectValues[f.effect]));
  setSetting(FX_MOTION_OFF_KEY, formData.get(FX_MOTION_OFF_KEY) === "on" ? "on" : "");
  setSetting("fx_showcase_hero", formData.get("fx_showcase_hero") === "on" ? "on" : "");

  // Step 1 — theme id through the same validated bridge as the gallery publish. Explicit classic
  // ("") CLEARS previous overrides so switching back to the default actually returns to defaults;
  // garbage (non-null but invalid) is ignored entirely, matching the playground action's rule.
  const themeRaw = formData.get("storefront_theme");
  if (themeRaw !== null) {
    const themeId = sanitizeStorefrontThemeId(themeRaw);
    if (themeId) {
      setSetting("storefront_theme", themeId);
      for (const [key, value] of publishThemeVars(themeId)) setSetting(key, value);
    } else if (String(themeRaw).trim() === "") {
      setSetting("storefront_theme", "");
      for (const [key] of publishThemeVars("classic")) setSetting(key, "");
    }
  }

  // Step 3 — custom palette writes the six override keys app/layout.tsx renders inline (accent is
  // the fifth bar → --color-volt-action; on-ink is DERIVED from the chosen ink — a light custom ink
  // gets dark headline text, so custom mode can never ship white-on-white either); preset mode keeps
  // whatever the selected theme published above (or the shipped defaults when classic).
  const colorsMode = formData.get("colors_mode") === "custom" ? "custom" : "preset";
  const palette = sanitizePalette({
    ink: formData.get("custom_ink"), panel: formData.get("custom_panel"),
    edge: formData.get("custom_edge"), volt: formData.get("custom_volt"), accent: formData.get("custom_accent"),
  });
  if (colorsMode === "custom") {
    setSetting("theme_ink", palette.ink);
    setSetting("theme_panel", palette.panel);
    setSetting("theme_edge", palette.edge);
    setSetting("theme_volt", palette.volt);
    setSetting("theme_accent", palette.accent);
    setSetting("theme_onink", onInkSetting(palette.ink));
  }

  // Step 5 — structure keys, each validated against the allowed value sets.
  const layout = sanitizeLayout({
    header: formData.get(LAYOUT_KEYS.header),
    grid: formData.get(LAYOUT_KEYS.grid),
    mobileCols: formData.get(LAYOUT_KEYS.mobileCols),
    container: formData.get(LAYOUT_KEYS.container),
    radius: formData.get(LAYOUT_KEYS.radius),
  });
  setSetting(LAYOUT_KEYS.header, layout.header);
  setSetting(LAYOUT_KEYS.grid, String(layout.grid));
  setSetting(LAYOUT_KEYS.mobileCols, String(layout.mobileCols));
  setSetting(LAYOUT_KEYS.container, layout.container);
  setSetting(LAYOUT_KEYS.radius, layout.radius);

  // Step 2 — logo width slider (clamped again here; the UI clamps too).
  const logoWidth = Math.min(480, Math.max(64, Number(formData.get("brand_logo_width")) || 160));
  setSetting("brand_logo_width", String(logoWidth));

  // Step 2 — image picks (owner request 2026-12-29): ride the draft until "Publiceren". Each rel is
  // category-isolated + disk-validated exactly like pickBrandMediaAction; an invalid or empty value
  // leaves the published slot untouched (no dead references can be published).
  for (const [field, key, kind] of WIZARD_ASSET_FIELDS) {
    const rel = String(formData.get(field) ?? "").trim();
    if (!rel) continue;
    if (!rel.startsWith(`${BRAND_DIRS[kind]}/`) || !isBrandMediaRel(rel)) continue; // tampered/garbage → ignore
    setSetting(key, rel);
  }

  // The one clean JSON snapshot — baseline for the wizard's next load + draft-restore banner.
  const config = sanitizeWizardConfig({
    themeId: getSetting("storefront_theme"),
    assets: { logoWidth, logo: getSetting("brand_logo"), favicon: getSetting("brand_favicon"), hero: getSetting("brand_hero"), footer: getSetting("brand_footer") },
    colors: { mode: colorsMode, custom: palette },
    layout,
  });
  config.effects = { ...effects, motionOff: formData.get(FX_MOTION_OFF_KEY) === "on" }; // sanitized above via FX_FIELDS; sanitizeWizardConfig intentionally ignores incoming effects
  // Step 4 — item display style rides its own key (the public home reads it); legacy fallback = the band.
  const display = sanitizeItemDisplay(formData.get("fx_display"));
  config.display = display;
  setSetting("fx_display", display);
  setSetting(WIZARD_CONFIG_KEY, JSON.stringify(config));
  revalidateSite();
  await actionRedirect("/admin/settings#wizard");
}

/** Clear every wizard-written key so the storefront returns to the shipped baseline. */
export async function resetStorefrontWizardAction(): Promise<void> {
  await requirePerm("settings");
  for (const f of FX_FIELDS) setSetting(f.key, "");
  setSetting(FX_MOTION_OFF_KEY, "");
  setSetting("fx_showcase_hero", "");
  setSetting("fx_display", "");
  setSetting("storefront_theme", "");
  for (const [key] of publishThemeVars("classic")) setSetting(key, "");
  setSetting(LAYOUT_KEYS.header, "");
  setSetting(LAYOUT_KEYS.grid, "");
  setSetting(LAYOUT_KEYS.mobileCols, "");
  setSetting(LAYOUT_KEYS.container, "");
  setSetting(LAYOUT_KEYS.radius, "");
  setSetting("brand_logo_width", "");
  // Step-2 image picks are wizard-owned since 2026-12-29 — reset returns them to the shipped baseline.
  setSetting("brand_logo", "");
  setSetting("brand_favicon", "");
  setSetting("brand_hero", "");
  setSetting("brand_footer", "");
  setSetting(WIZARD_CONFIG_KEY, "");
  revalidateSite();
  await actionRedirect("/admin/settings#wizard");
}
