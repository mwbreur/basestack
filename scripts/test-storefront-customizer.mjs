// Storefront Appearance Customizer guards (owner report 2026-12-26): the four fixes must never
// silently regress — (1) showroom is a DISTINCT identity from classic and minimal is not pure
// white, (2) the fifth custom-colour bar (accent → theme_accent → --color-volt-action) is wired
// through schema, publish action, layout bridge AND the wizard UI, (3) the live preview sits below
// the step-navigation bar at full width (no 360px sticky column — the "stuck in mobile" bug), and
// (4) the product-raster options are greyed out with a message while 'lopende band' (marquee) is
// selected so a raster choice can never overwrite the band setting. Pure-function assertions on the
// lib modules + static wiring checks against component/action/layout source. ALWAYS re-execs itself
// under scripts/ts-register.mjs so every node version takes one deterministic path — the "skip the
// hook when node has native TS" shortcut is unsafe: native ESM never guesses extensions for
// extensionless relative specifiers inside .ts files (lesson bug:ci-red-tmp-staging-extensionless-imports;
// same fix as test-timeline.mjs). Does NOT touch run-regressions.mjs (auto-globbed).
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadAdminDicts } from "./admin-dicts.mjs";

const ROOT = process.cwd();

if (!process.env.BS_TS_REGISTERED) {
  const self = new URL(import.meta.url).pathname;
  try {
    const out = execFileSync(process.execPath, ["--import", "./scripts/ts-register.mjs", self], {
      cwd: ROOT, encoding: "utf8", env: { ...process.env, BS_TS_REGISTERED: "1" },
    });
    process.stdout.write(out);
  } catch (e) {
    process.stdout.write(e.stdout ?? "");
    process.exit(1);
  }
  process.exit(0);
}

const { STOREFRONT_THEMES, themeById, publishThemeVars, validatePalette, relLuminance } =
  await import(new URL("../lib/storefront-themes.ts", import.meta.url).href);
const { wizardDefaults, sanitizePalette, DISPLAY_VALUES } =
  await import(new URL("../lib/storefront-wizard.ts", import.meta.url).href);

const HEX = /^#[0-9a-f]{6}$/i;
const read = (rel) => readFileSync(`${ROOT}/${rel}`, "utf8");

// ── 1. distinct identities: showroom ≠ classic, minimal not pure white ────────────────────────
const showroom = themeById("showroom");
const classic = themeById("classic");
const minimal = themeById("minimal");
assert.ok(showroom && classic && minimal, "all three identities exist");
assert.notEqual(showroom.palette.volt.toLowerCase(), classic.palette.volt.toLowerCase(),
  "showroom accent differs from classic (owner: the two read as the same scheme)");
assert.notEqual(showroom.palette.voltAction.toLowerCase(), classic.palette.voltAction.toLowerCase(),
  "showroom action colour differs from classic");
assert.notEqual(showroom.palette.ink.toLowerCase(), classic.palette.ink.toLowerCase(),
  "showroom page background differs from classic");
for (const t of [showroom, classic, minimal]) {
  assert.deepEqual(validatePalette(t.palette), [], `${t.id} still satisfies the contrast contract`);
}
assert.notEqual(minimal.palette.ink.toLowerCase(), "#ffffff",
  "minimal is a soft off-white, not pure #fff (owner: 'minimal modern is to white')");
assert.ok(relLuminance(minimal.palette.ink) > 0.5, "minimal stays a LIGHT base");

// ── 2. fifth bar wiring: publishThemeVars carries theme_accent ────────────────────────────────
for (const t of STOREFRONT_THEMES) {
  const vars = publishThemeVars(t.id);
  assert.equal(vars.length, 6, `publishThemeVars(${t.id}) publishes six keys`);
  const accent = vars.find(([k]) => k === "theme_accent");
  assert.ok(accent, `publishThemeVars(${t.id}) includes theme_accent`);
  if (t.isDefault) assert.equal(accent[1], "", "classic clears theme_accent → stylesheet default");
  else assert.equal(accent[1].toLowerCase(), t.palette.voltAction.toLowerCase(),
    `${t.id} publishes its palette volt-action as theme_accent`);
}

// CustomPalette.accent: defaults valid, sanitiser strict (garbage → default, never injected).
const d = wizardDefaults();
assert.match(d.colors.custom.accent, HEX, "wizard default accent is a #rrggbb hex");
assert.equal(sanitizePalette({}).accent, d.colors.custom.accent, "missing accent falls back to the default");
assert.equal(sanitizePalette({ accent: "#ff8800" }).accent, "#ff8800", "valid accent passes through");
for (const junk of ["", "red", "#12345", "#gggggg", "<script>", "../../etc/passwd"]) {
  assert.equal(sanitizePalette({ accent: junk }).accent, d.colors.custom.accent, `accent junk "${junk}" → default`);
}
assert.ok(DISPLAY_VALUES.includes("marquee"), "lopende band remains a display value");

// ── 3. wizard component wiring (static source checks) ────────────────────────────────────────
const wiz = read("components/StorefrontWizard.tsx");
// exactly ONE colour-row array, and it carries all five bars including accent
const colorRows = wiz.split("\n").filter((l) => l.includes("wiz.colorInk"));
assert.equal(colorRows.length, 1, "exactly one custom-colour row array (no duplicate lines)");
for (const key of ["ink", "panel", "edge", "volt", "accent"]) {
  assert.ok(wiz.includes(`"${key}", "wiz.color${key === "ink" ? "Ink" : key === "panel" ? "Panel" : key === "edge" ? "Edge" : key === "volt" ? "Volt" : "Accent"}"`),
    `colour row includes the ${key} bar`);
}
assert.ok(wiz.includes('name="custom_accent"'), "publish form carries custom_accent");
assert.ok(wiz.includes("voltAction: c.accent"), "preview palette uses the custom accent for action buttons");
// preview below the nav bar, full width — the mobile-lock structure must be gone for good
assert.ok(wiz.indexOf('t(lang, "wiz.next")') < wiz.indexOf('t(lang, "wiz.previewLabel")'),
  "live preview renders AFTER the volgende/publish bar");
assert.ok(!wiz.includes("lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]"), "no 360px side-column grid (stuck-mobile bug)");
assert.ok(!wiz.includes("order-1") && !wiz.includes("lg:sticky"), "preview is not an ordered sticky side column anymore");
// marquee guard: raster options disabled + message while 'lopende band' is selected
assert.ok(wiz.includes('const marqueeActive = config.display === "marquee";'), "marquee guard flag exists");
assert.ok(wiz.includes("{marqueeActive && ("), "raster fieldset shows the marquee-selected message");
assert.ok(wiz.includes('t(lang, "wiz.gridMarqueeNote")'), "message uses the i18n key");
const disabledCount = (wiz.match(/disabled=\{marqueeActive\}/g) ?? []).length;
assert.ok(disabledCount >= 3, `grid WireCards + mobile-cols buttons are disabled while marquee is active (found ${disabledCount})`);

// ── 4. server wiring: action writes theme_accent; layout renders --color-volt-action ──────────
const actions = read("app/admin/(app)/settings/actions.ts");
assert.ok(actions.includes('accent: formData.get("custom_accent")'), "publish sanitises custom_accent");
assert.ok(actions.includes('setSetting("theme_accent", palette.accent)'), "custom mode persists theme_accent");
const layout = read("app/layout.tsx");
assert.ok(layout.includes('"theme_accent"'), "layout override list includes theme_accent");
assert.ok(layout.includes('"--color-volt-action"'), "theme_accent renders as --color-volt-action");
assert.ok(layout.includes('theme_accent: "--color-volt-action"'), "preview branch maps theme_accent → --color-volt-action");
assert.ok(layout.includes('["theme_accent", preview.colors.custom.accent]'), "custom-mode preview carries the accent");
// text-colour fix (owner report 2026-12-28): the sixth bridge key must stay wired end-to-end, or a
// light theme silently regresses to white-on-white headlines.
assert.ok(layout.includes('"theme_onink"'), "layout override list includes theme_onink");
assert.ok(layout.includes('"--color-on-ink"'), "theme_onink renders as --color-on-ink");
assert.ok(layout.includes('theme_onink: "--color-on-ink"'), "preview branch maps theme_onink → --color-on-ink");
assert.ok(layout.includes('onInkSetting(preview.colors.custom.ink)'), "custom-mode preview DERIVES on-ink from the chosen ink");
assert.ok(actions.includes('setSetting("theme_onink", onInkSetting(palette.ink))'), "custom mode persists derived theme_onink");

// ── 5. i18n keys exist in BOTH dictionaries (parity suite covers key-set equality) ────────────
const { nl, en } = loadAdminDicts(ROOT);
for (const key of ["wiz.colorAccent", "wiz.gridMarqueeNote"]) {
  assert.ok(nl[key] && nl[key].length > 10, `${key} has an NL value`);
  assert.ok(en[key] && en[key].length > 10, `${key} has an EN value`);
}
assert.match(nl["wiz.gridMarqueeNote"], /Lopende band/i, "NL message names the lopende band");

// ── 6. globals.css showroom block stays in sync with the STOREFRONT_THEMES palette ────────────
const css = read("app/globals.css");
const block = /\[data-storefront-theme="showroom"\]\s*\{([^}]*)\}/s.exec(css);
assert.ok(block, "globals.css still ships the showroom block");
const expect = {
  "--color-ink": showroom.palette.ink, "--color-panel": showroom.palette.panel,
  "--color-edge": showroom.palette.edge, "--color-volt": showroom.palette.volt,
  "--color-volt-action": showroom.palette.voltAction, "--color-volt-dim": showroom.palette.voltDim,
  "--color-body": showroom.palette.body,
};
for (const [cssVar, hex] of Object.entries(expect)) {
  const m = new RegExp(`${cssVar}:\\s*(#[0-9a-f]{6})`, "i").exec(block[1]);
  assert.ok(m, `showroom block sets ${cssVar}`);
  assert.equal(m[1].toLowerCase(), hex.toLowerCase(), `showroom block ${cssVar} mirrors the theme palette`);
}

console.log("test-storefront-customizer: all assertions passed");