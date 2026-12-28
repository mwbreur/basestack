// Issue #98: storefront theme gallery guards.
// Pure-function assertions on lib/storefront-themes.ts (four identities, contrast contract, id
// sanitisation, publish bridge vars) + static wiring checks against the component and the settings
// action so gallery, action and layout-rendered keys can never silently drift apart. Re-execs itself
// under scripts/ts-register.mjs when the host node lacks native TypeScript type-stripping, mirroring
// scripts/test-storefront-playground.mjs. Does NOT touch run-regressions.mjs.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadAdminDicts } from "./admin-dicts.mjs";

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
  CONTRAST_CONTRACT,
  DEFAULT_THEME_ID,
  LIGHT_BASE_TEXT,
  STOREFRONT_THEMES,
  THEME_IDS,
  contrastRatio,
  onInkSetting,
  publishThemeVars,
  relLuminance,
  sanitizeStorefrontThemeId,
  themeById,
  validatePalette,
} = await import(new URL("../lib/storefront-themes.ts", import.meta.url).href);

// ── 0. contrast maths sanity (known WCAG reference pairs) ────────────────────────────
assert.ok(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 0.01, "black/white = 21:1");
assert.equal(contrastRatio("#ffffff", "#ffffff"), 1, "same colour = 1:1");
assert.ok(Number.isNaN(relLuminance("not-a-colour")), "garbage hex → NaN, never a fake ratio");

// ── 1. gallery shape: six identities (#98 four +britannia +gouda owner requests), unique ids,
//    exactly one default, every identity carries a valid one-click quick bundle ─────────
const expectedIds = ["showroom", "classic", "motorsport", "minimal", "britannia", "gouda"];
assert.deepEqual([...THEME_IDS].sort(), [...expectedIds].sort(), "the six theme ids exist");
// quick-bundle contract (owner request 2026-12-28): layout/header/overlay values must come from
// the same allowed sets the settings actions enforce, so one-click can never write a value the
// public renderer would reject.
const OK_LAYOUTS = ["classic", "showroom"];
const OK_HEADERS = ["solid", "transparent", "glass"];
const OK_OVERLAYS = ["none", "subtle", "strong"];
for (const t of STOREFRONT_THEMES) {
  assert.ok(OK_LAYOUTS.includes(t.quick.layout), `${t.id}: quick layout is renderable`);
  assert.ok(OK_HEADERS.includes(t.quick.headerStyle), `${t.id}: quick header style is renderable`);
  assert.ok(OK_OVERLAYS.includes(t.quick.heroOverlay), `${t.id}: quick hero overlay is renderable`);
  assert.equal(typeof t.quick.sticky, "boolean", `${t.id}: quick sticky is a boolean`);
}
assert.equal(new Set(THEME_IDS).size, THEME_IDS.length, "theme ids are unique");
const defaults = STOREFRONT_THEMES.filter((t) => t.isDefault);
assert.equal(defaults.length, 1, "exactly one default identity (Classic is always restorable)");
assert.equal(defaults[0].id, DEFAULT_THEME_ID, "the default id constant matches the flagged theme");
for (const t of STOREFRONT_THEMES) {
  assert.match(t.id, /^[a-z0-9-]+$/, `theme id ${t.id} is lowercase ASCII`);
  assert.ok(t.labelKey && t.descKey, `theme ${t.id} has i18n label + desc keys`);
  for (const [k, v] of Object.entries(t.palette)) {
    assert.match(v, /^#[0-9a-f]{6}$/i, `${t.id}.${k} is a #rrggbb hex`);
  }
  assert.equal(t.palette.card, t.palette.panel, `${t.id}: card stays equal to panel (guide §1)`);
}

// ── 2. contrast contract: every shipped palette passes all four pairs ────────────────
for (const c of CONTRAST_CONTRACT) {
  for (const t of STOREFRONT_THEMES) {
    const ratio = contrastRatio(c.fg(t.palette), c.bg(t.palette));
    assert.ok(ratio >= c.min, `${t.id}: ${c.name} = ${ratio.toFixed(2)} must be ≥ ${c.min}`);
  }
}
for (const t of STOREFRONT_THEMES) {
  assert.deepEqual(validatePalette(t.palette), [], `${t.id} has no contract violations`);
  // the guide's button table additionally wants white-on-volt-action ≥ 4.5 — all palettes clear it
  const wa = contrastRatio("#ffffff", t.palette.voltAction);
  assert.ok(wa >= 4.5, `${t.id}: white-on-volt-action = ${wa.toFixed(2)} clears the stricter 4.5 rule too`);
}

// ── 3. classic === shipped defaults EXACTLY (parse app/globals.css @theme block) ─────
const css = readFileSync("app/globals.css", "utf8");
const themeBlock = /@theme\s*\{([^}]*)\}/s.exec(css);
assert.ok(themeBlock, "globals.css has an @theme block");
const shipped = {};
for (const m of themeBlock[1].matchAll(/--color-(volt-dim|volt-action|volt|ink|panel|card|edge|body)\s*:\s*(#[0-9a-fA-F]{6})/g)) {
  shipped[`--color-${m[1]}`] = m[2].toLowerCase();
}
const classic = themeById("classic");
assert.ok(classic, "classic theme exists");
for (const token of ["ink", "panel", "card", "edge", "volt", "voltDim", "voltAction", "body"]) {
  const cssKey = `--color-${token === "voltDim" ? "volt-dim" : token === "voltAction" ? "volt-action" : token}`;
  assert.equal(classic.palette[token].toLowerCase(), shipped[cssKey], `classic.${token} is byte-identical to the shipped ${cssKey}`);
}

// ── 4. showroom mirrors the curated preset in lib/theme-presets.ts (single source) ───
const { THEME_PRESETS } = await import(new URL("../lib/theme-presets.ts", import.meta.url).href);
const preset = THEME_PRESETS.showroom;
assert.ok(preset, "theme-presets still ships the showroom entry");
const showroom = themeById("showroom");
assert.equal(showroom.palette.volt.toLowerCase(), preset.volt.toLowerCase(), "showroom volt matches the preset accent");
assert.equal(showroom.palette.voltDim.toLowerCase(), preset.voltDim.toLowerCase(), "showroom volt-dim matches the preset accent");
for (const [cssVar, hex] of Object.entries(preset.palette ?? {})) {
  const token = cssVar.replace("--color-", "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  assert.equal(showroom.palette[token].toLowerCase(), hex.toLowerCase(), `showroom.${token} mirrors ${cssVar}`);
}

// ── 5. id sanitisation: valid ids pass; garbage is rejected (null → action ignores) ──
for (const id of expectedIds) assert.equal(sanitizeStorefrontThemeId(id), id, `${id} passes through`);
assert.equal(sanitizeStorefrontThemeId("  SHOWROOM  "), "showroom", "whitespace/case normalised");
for (const junk of ["", "   ", "default", "Showroomx", "<script>alert(1)</script>", "../../etc/passwd", "null", "undefined", "0", "#8b5cf6", "classic classic"]) {
  assert.equal(sanitizeStorefrontThemeId(junk), null, `garbage id ${JSON.stringify(junk)} → rejected`);
}
assert.equal(sanitizeStorefrontThemeId(undefined), null, "missing field → rejected");
assert.equal(sanitizeStorefrontThemeId(null), null, "null field → rejected");
assert.equal(themeById("nope"), undefined, "unknown id resolves to nothing (callers fall back)");

// ── 6. publish bridge: layout.tsx renders exactly theme_volt/ink/panel/edge/accent/onink ───────
// Six bridge keys since the text-colour fix (owner report 2026-12-28: light themes went white-on-white);
// classic clears all six. theme_onink is DERIVED: "" on dark inks (shipped #fff returns), the palette's
// body role on light inks — so every identity ships readable headline text on its own base.
const LAYOUT_KEYS = ["theme_volt", "theme_ink", "theme_panel", "theme_edge", "theme_accent", "theme_onink"];
for (const id of expectedIds) {
  const vars = Object.fromEntries(publishThemeVars(id));
  assert.deepEqual(Object.keys(vars).sort(), [...LAYOUT_KEYS].sort(), `${id}: publishes exactly the six layout-rendered keys`);
  if (id === "classic") {
    for (const k of LAYOUT_KEYS) assert.equal(vars[k], "", `classic publish clears ${k} → shipped defaults return`);
  } else {
    const t = themeById(id);
    assert.equal(vars.theme_volt, t.palette.volt);
    assert.equal(vars.theme_ink, t.palette.ink);
    assert.equal(vars.theme_panel, t.palette.panel);
    assert.equal(vars.theme_edge, t.palette.edge);
    const expectOnInk = relLuminance(t.palette.ink) > 0.5 ? t.palette.body : ""; // "" → shipped white returns
    assert.equal((vars.theme_onink || "").toLowerCase(), expectOnInk.toLowerCase(),
      `${id}: theme_onink carries readable text for its own ink (${expectOnInk || "shipped white"})`);
  }
}
assert.deepEqual(publishThemeVars("garbage"), [], "unknown id publishes nothing");

// ── 7. static wiring: wizard (playground UI retired 2026-12-26) + action stay in sync ──
const comp = readFileSync("components/StorefrontWizard.tsx", "utf8"); // the customizer inherited every publish responsibility
const actions = readFileSync("app/admin/(app)/settings/actions.ts", "utf8");

// the hidden storefront_theme input rides the SAME onPublish form and carries the draft selection
assert.match(comp, /name="storefront_theme"/, "component posts the hidden storefront_theme field");
assert.match(comp, /value=\{config\.themeId\}/, "the hidden input carries the local draft theme id (never the live site)");
// issue #91 drift guard must still hold: the wizard derives fx input names from FX_FIELDS (single source of truth)
assert.ok(!/name=[{"`]fx-/.test(comp), 'no dash-prefixed "fx-" form names — they never match FX_FIELDS keys');
assert.match(comp, /FX_FIELDS\.map\(\(f\)/, "wizard fx inputs iterate FX_FIELDS (names cannot drift from the storage layer)");
// the action validates + stores the id and writes the bridge keys
assert.match(actions, /sanitizeStorefrontThemeId/, "saveStorefrontFxAction sanitises storefront_theme");
assert.match(actions, /const themeId = sanitizeStorefrontThemeId\(themeRaw\);[\s\S]{0,120}setSetting\("storefront_theme", themeId\)/, "wizard action validates the id, then persists it");
// admin isolation (owner report 2026-12-28): both admin shells pin the shipped dark palette, so a
// light storefront theme can never repaint admin fields/headings white-on-white.
for (const shell of ["app/admin/(app)/layout.tsx", "app/admin/(auth)/layout.tsx"]) {
  assert.match(readFileSync(shell, "utf8"), /adminPaletteReset\(\)/, `${shell} pins the shipped dark palette`);
}
// derived text colour: dark/garbage inks need no override, light inks flip to the fallback role.
assert.equal(onInkSetting("#0b0b0d"), "", "dark ink → no override (shipped white returns)");
assert.equal(onInkSetting("not-a-colour"), "", "garbage hex → no override, never injected");
assert.equal(onInkSetting("#ffffff"), LIGHT_BASE_TEXT, "pure-white ink → dark fallback text");
assert.equal(onInkSetting("#f2efe9", "#1c1917"), "#1c1917", "light ink uses the designer-chosen body role when given");
assert.match(actions, /publishThemeVars/, "publish writes the four theme_* bridge keys");
assert.match(actions, /for \(const \[key\] of publishThemeVars\("classic"\)\) setSetting\(key, ""\)/, "reset clears storefront_theme AND the bridge keys");

// every fx.theme.* key referenced anywhere must exist in BOTH live dictionaries, parsed
// straight from lib/admin-i18n.ts (the old /tmp/i18n-add-98.json staging file only existed on
// the machine that prepared the merge — CI died with ENOENT on it, every run)
const libThemes = readFileSync("lib/storefront-themes.ts", "utf8");
const refs = new Set([
  ...[...comp.matchAll(/"(fx\.theme\.[^"]+)"/g)].map((m) => m[1]),
  ...[...libThemes.matchAll(/"(fx\.theme\.[^"]+)"/g)].map((m) => m[1]),
]);
// The gallery UI moved into the wizard's theme step; labels are built dynamically
// (`fx.theme.${id}.label`), so only chrome + lib references are statically greppable.
// Every dictionary still carries the full set (parity guard enforces it) — this guard now
// asserts the statically-referenced subset stays wired in BOTH dictionaries.
assert.ok(refs.size >= 8, `theme lib + wizard reference ${refs.size} fx.theme.* keys statically`);
const dicts = loadAdminDicts();
for (const key of refs) {
  assert.ok(dicts.nl[key], `nl dictionary has ${key}`);
  assert.ok(dicts.en[key], `en dictionary has ${key}`);
}
// and every theme labelKey/descKey must be among the referenced keys (no dangling i18n refs)
for (const t of STOREFRONT_THEMES) {
  assert.ok(refs.has(t.labelKey), `${t.id} label key ${t.labelKey} is wired`);
  assert.ok(refs.has(t.descKey), `${t.id} desc key ${t.descKey} is wired`);
}

console.log("test-storefront-themes: ALL GOOD");
for (const t of STOREFRONT_THEMES) {
  const r = CONTRAST_CONTRACT.map((c) => `${c.name}=${contrastRatio(c.fg(t.palette), c.bg(t.palette)).toFixed(2)}`).join("  ");
  console.log(`  ${t.id.padEnd(10)} ${r}`);
}