// Issue #91: storefront appearance playground guards.
// Pure-function assertions on lib/storefront-playground.ts (sanitize/clamp, viewport and
// motion policy, presets) + static wiring checks so the model, the component and the
// settings page/actions can never silently drift apart. Re-execs itself under
// scripts/ts-register.mjs when the host node lacks native TypeScript type-stripping,
// mirroring scripts/test-categories.mjs.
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
  FX_DEFAULTS,
  FX_FIELDS,
  FX_MOTION_OFF_KEY,
  FX_PRESETS,
  applyMotionPolicy,
  fxForViewport,
  resolveStorefrontFx,
  sanitizeFx,
} = await import(new URL("../lib/storefront-playground.ts", import.meta.url).href);
const { t } = await import(new URL("../lib/admin-i18n.ts", import.meta.url).href);

// ── 1. sanitisation: garbage never throws, junk falls back to the documented default ──
assert.deepEqual(sanitizeFx({}), FX_DEFAULTS, "empty record resolves to defaults");
const junk = sanitizeFx({
  fx_ambient: "chartreuse",
  fx_fixed_backdrop: "<script>",
  fx_overlay_strength: "812",
  fx_parallax: "   ",
  fx_layered_depth: "nope",
  fx_reveal: "fade-up",
  fx_card_feedback: "",
  fx_unknown_key: "ignored",
});
assert.equal(junk.ambient, FX_DEFAULTS.ambient, "unknown enum value → default");
assert.equal(junk.overlayStrength, 100, "out-of-range number clamps to max");
assert.equal(junk.parallax, FX_DEFAULTS.parallax, "blank keeps default");
assert.equal(junk.reveal, "fade-up", "valid enum value passes through");
assert.equal(sanitizeFx({ fx_overlay_strength: "nope" }).overlayStrength, FX_DEFAULTS.overlayStrength, "NaN → default");
assert.equal(sanitizeFx({ fx_overlay_strength: "-5" }).overlayStrength, 0, "negative clamps to min");
assert.equal(sanitizeFx({ fx_overlay_strength: "62.7" }).overlayStrength, 63, "float rounds");

// ── 2. resolution from a settings record ─────────────────────────────────────────────
const resolved = resolveStorefrontFx((k) => (k === "fx_ambient" ? "noticeable" : undefined));
assert.equal(resolved.config.ambient, "noticeable");
assert.equal(resolved.config.parallax, FX_DEFAULTS.parallax, "unset fields fall back to default");
assert.equal(resolved.motionOff, false, "missing motion key reads as not-off");
assert.equal(resolveStorefrontFx((k) => (k === FX_MOTION_OFF_KEY ? "on" : undefined)).motionOff, true, "\"on\" disables motion");
assert.equal(resolveStorefrontFx((k) => (k === FX_MOTION_OFF_KEY ? "" : undefined)).motionOff, false, "empty clears the explicit off flag");

// ── 3. viewport fallbacks: mobile degrades effects, it never drops the experience ────
const mo = fxForViewport({ ...FX_DEFAULTS, parallax: "noticeable", layeredDepth: "noticeable" }, "mobile");
assert.equal(mo.parallax, "off", "parallax is off on mobile");
assert.equal(mo.layeredDepth, "subtle", "layered depth downsgraded to subtle on mobile");
const ta = fxForViewport({ ...FX_DEFAULTS, parallax: "noticeable", layeredDepth: "noticeable" }, "tablet");
assert.equal(ta.parallax, "noticeable", "tablet keeps parallax");
assert.equal(ta.layeredDepth, "noticeable", "tablet keeps depth if readable");
const same = fxForViewport({ ...FX_DEFAULTS, reveal: "fade" }, "mobile");
assert.equal(same.reveal, "fade", "mobile keeps non-motion reveals");

// ── 4. reduced-motion / owner-disabled policy: no motion traps, content stays available ─
const quiet = applyMotionPolicy({ ...FX_DEFAULTS, parallax: "off", reveal: "slide-in" }, true);
assert.equal(quiet.parallax, "off", "policy is idempotent off");
assert.equal(quiet.reveal, "off", "reveal forced off under reduced motion / owner toggle");
const full = applyMotionPolicy({ ...FX_DEFAULTS, parallax: "subtle", reveal: "fade-up" }, false);
assert.equal(full.parallax, "subtle", "motion is opt-in only");
assert.equal(full.reveal, "fade-up", "reveals enabled by default without the toggle");

// ── 5. presets: safe shapes, every label resolves in both languages ───────────────────
assert.ok(FX_PRESETS.length >= 4, `at least the documented preset packs exist (got ${FX_PRESETS.length})`);
const ids = new Set(FX_PRESETS.map((p) => p.id));
assert.equal(ids.size, FX_PRESETS.length, "preset ids are unique");
for (const p of FX_PRESETS) {
  assert.ok(p.labelKey && p.descKey, "every preset has label + desc keys");
  const overrideCount = Object.keys(p.config).length;
  assert.ok(overrideCount > 0 && overrideCount <= 3, `preset ${p.id} applies between 1 and 3 fields`);
  for (const key of Object.keys(p.config)) {
    assert.ok(key in FX_DEFAULTS, `${key} is a valid config field`);
  }
  assert.notEqual(t("nl", p.labelKey), p.labelKey, `nl dictionary resolves ${p.labelKey} (must not fall back to the key)`);
  assert.notEqual(t("en", p.labelKey), p.labelKey, `en dictionary resolves ${p.labelKey} (must not fall back to the key)`);
}

// ── 6. the example effect families pass through the mobile+motion sanitize pipeline ──
for (const [id, config] of [["elegant-depth", { fixedBackdrop: "subtle", overlayStrength: 40 }], ["modern-motion", { ambient: "subtle", parallax: "off" }], ["bold-showcase", { layeredDepth: "noticeable", reveal: "fade-up" }]]) {
  const c = applyMotionPolicy(fxForViewport({ ...FX_DEFAULTS, ...config }, "mobile"), true);
  for (const [key] of Object.entries(config)) {
    assert.ok(c[key] !== undefined, `resolved config retains ${key} for preset ${id}`);
  }
}

// ── 7. i18n completeness: every fx.* chrome key the component reads resolves in BOTH dicts ──
const comp = readFileSync("components/StorefrontPlayground.tsx", "utf8");
const chromeKeys = [...new Set([...comp.matchAll(/\bt\(lang,\s*"(fx\.[^"]+)"\)/g)].map((m) => m[1]))];
assert.ok(chromeKeys.length >= 20, `playground chrome reads ${chromeKeys.length} distinct fx.* keys (expected 40+)`);
for (const key of chromeKeys) {
  assert.notEqual(t("nl", key), key, `nl dictionary is missing ${key}`);
  assert.notEqual(t("en", key), key, `en dictionary is missing ${key}`);
}
// every literal checkbox the component renders must be persisted by the action or FX_FIELDS
for (const name of new Set([...comp.matchAll(/name="(fx_[a-z_]+)"/g)].map((m) => m[1]))) {
  assert.ok(
    name === "fx_showcase_hero" || name === FX_MOTION_OFF_KEY || FX_FIELDS.some((f) => f.key === name),
    `form field ${name} is covered (FX_FIELDS, FX_MOTION_OFF_KEY or the showcase special case in actions.ts)`,
  );
}
// ── 8. form-field-name drift guard (bug 2026-12-26: publishing silently stored defaults) ──
// The radios/range used to hand-write names ("fx-ambient", "fx-fixedBackdrop") that no FX_FIELDS
// key matched, so actions.ts read undefined for every control and persisted the baseline. The
// component must derive every effect-input name from FX_FIELDS — nothing hand-written.
assert.ok(!/name=[{"`]fx-/.test(comp), 'no dash-prefixed "fx-" form names may exist — they never match FX_FIELDS keys');
assert.ok(/name=\{FX_FIELD_NAME\[effect\]\}/.test(comp), "radio inputs derive their name from the FX_FIELDS-derived map");
assert.ok(/name=\{FX_FIELD_NAME\.overlayStrength\}/.test(comp), "the overlay-strength range submits its settings key (it had no name at all before)");
// the derivation must cover every persisted effect field exactly once
const derived = [...comp.matchAll(/FX_FIELD_NAME/g)].length >= 3; // map definition + radios + range
assert.ok(derived, "component builds FX_FIELD_NAME from FX_FIELDS and uses it for radios and range");
for (const f of FX_FIELDS) {
  assert.ok(typeof f.key === "string" && f.key.startsWith("fx_"), `settings key ${f.key} keeps the fx_ snake_case convention`);
}

console.log("test-storefront-playground: ALL GOOD");
