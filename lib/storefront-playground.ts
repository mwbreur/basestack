/** Issue #91 — live storefront appearance playground (admin settings).
 *
 * Pure configuration model for the owner-facing preview. Deliberately free of any
 * "use client" directive AND of any import from ./db: every rule below is unit-testable
 * without a server or database (scripts/test-storefront-playground.mjs imports this module
 * through scripts/ts-hook.mjs and asserts sanitisation, preset composition and the
 * reduced-motion / mobile fallbacks). Persistence is handled by the settings actions,
 * which iterate FX_FIELDS — the single source of truth for what may be stored.
 *
 * Contract for consumers:
 *   - experimenting never writes: the admin page resolves the PUBLISHED state via
 *     resolveStorefrontFx() and passes it to <StorefrontPlayground initial={…} />, which
 *     keeps all edits in local React state until the owner explicitly publishes.
 *   - FX_DEFAULTS reproduces Example A (Clean & Static) exactly: no motion, no backdrop —
 *     a fresh or legacy install is visually unchanged until the owner picks something.
 */

/** Intensity scale shared by every visual effect (issue #91: "off / subtle / noticeable"). */
export type FxIntensity = "off" | "subtle" | "noticeable";
/** Example F offers three reveal flavours; "off" keeps content always visible. */
export type RevealMode = "off" | "fade" | "fade-up" | "slide-in";
/** Example G feedback levels: off, a restrained lift+shadow, or the livelier zoom variant. */
export type CardFeedbackLevel = "off" | "restrained" | "lively";
/** The device sizes the owner can preview (issue #91 requires desktop/tablet/mobile). */
export type PlaygroundDevice = "desktop" | "tablet" | "mobile";

export interface StorefrontFxConfig {
  /** Example E — ambient gradient backdrop with soft blurred light accents. */
  ambient: FxIntensity;
  /** Example B — wide photographic image behind the content (fixed on desktop, static on mobile). */
  fixedBackdrop: FxIntensity;
  /** Example B — readability scrim strength over the backdrop, 0–100 (clamped, never rejected). */
  overlayStrength: number;
  /** Example C — hero parallax. Mobile always degrades to off (see fxForViewport). */
  parallax: FxIntensity;
  /** Example D — layered depth in the hero (2–3 decorative layers at different rates). */
  layeredDepth: FxIntensity;
  /** Example F — scroll-reveal flavour for content sections. */
  reveal: RevealMode;
  /** Example G — product-card interaction feedback. */
  cardFeedback: CardFeedbackLevel;
  /** Example H — bold showcase hero (advanced opt-in, never the default). */
  showcaseHero: boolean;
}

/** The static baseline: every effect off. Example A IS the default configuration. */
export const FX_DEFAULTS: StorefrontFxConfig = {
  ambient: "off",
  fixedBackdrop: "off",
  overlayStrength: 55,
  parallax: "off",
  layeredDepth: "off",
  reveal: "off",
  cardFeedback: "off",
  showcaseHero: false,
};

/** Settings-table key for the explicit no-motion switch (persisted separately from the
 * effect choices so an owner's treatment survives toggling movement off and on again). */
export const FX_MOTION_OFF_KEY = "fx_motion_off";

interface FxFieldEnum { key: string; effect: keyof StorefrontFxConfig; allowed: readonly string[] }
interface FxFieldNumber { key: string; effect: keyof StorefrontFxConfig; min: number; max: number }
export type FxField = FxFieldEnum | FxFieldNumber;

/** One row per persisted effect control. actions.ts writes exactly these keys (validated
 * here), reset clears them, and the admin page reads them through resolveStorefrontFx(). */
export const FX_FIELDS: readonly FxField[] = [
  { key: "fx_ambient", effect: "ambient", allowed: ["off", "subtle", "noticeable"] },
  { key: "fx_fixed_backdrop", effect: "fixedBackdrop", allowed: ["off", "subtle", "noticeable"] },
  { key: "fx_overlay_strength", effect: "overlayStrength", min: 0, max: 100 },
  { key: "fx_parallax", effect: "parallax", allowed: ["off", "subtle", "noticeable"] },
  { key: "fx_layered_depth", effect: "layeredDepth", allowed: ["off", "subtle", "noticeable"] },
  { key: "fx_reveal", effect: "reveal", allowed: ["off", "fade", "fade-up", "slide-in"] },
  { key: "fx_card_feedback", effect: "cardFeedback", allowed: ["off", "restrained", "lively"] },
];

/** Validate + clamp one raw field value into a config key. Unknown/garbage → the default,
 * matching the readOneOf convention in lib/presentation.ts (issue #36). */
function sanitizeField(field: FxField, raw: string | undefined): StorefrontFxConfig[typeof field.effect] {
  const v = String(raw ?? "").trim();
  // Empty/unset means "no override stored" — fall back to the default, NOT to Number("")===0.
  if (v === "") return FX_DEFAULTS[field.effect];
  if ("allowed" in field) {
    const allowed = field.allowed as readonly string[];
    return allowed.includes(v) ? (v as StorefrontFxConfig[typeof field.effect]) : FX_DEFAULTS[field.effect];
  }
  const n = Number(v);
  if (!Number.isFinite(n)) return FX_DEFAULTS[field.effect];
  return Math.min(field.max, Math.max(field.min, Math.round(n))) as StorefrontFxConfig[typeof field.effect];
}

/** Turn a raw settings record into a complete, clamped configuration. Values outside the
 * allowed set never throw — they fall back to the default treatment (issue #91 guardrail:
 * junk input must not break the admin UI or the preview). */
export function sanitizeFx(raw: Record<string, string | undefined>): StorefrontFxConfig {
  const out = { ...FX_DEFAULTS };
  for (const field of FX_FIELDS) {
    (out as Record<string, unknown>)[field.effect] = sanitizeField(field, raw[field.key]);
  }
  return out;
}

/** Resolve the published state for one request. `read` is injected so unit tests can pass a
 * fake getter — this module never imports lib/db.ts itself. Returns the effect config plus
 * the owner's explicit no-motion flag (reduced-motion overrides are applied at render time). */
export function resolveStorefrontFx(
  read: (key: string) => string | undefined,
): { config: StorefrontFxConfig; motionOff: boolean } {
  const raw: Record<string, string | undefined> = {};
  for (const field of FX_FIELDS) raw[field.key] = read(field.key);
  const config = sanitizeFx(raw);
  // Special case: the showcase hero (example H) is an opt-in extra outside FX_FIELDS —
  // it must still survive a publish, so it gets its own explicit settings read.
  config.showcaseHero = String(read("fx_showcase_hero") ?? "").trim() === "on";
  return {
    config,
    motionOff: String(read(FX_MOTION_OFF_KEY) ?? "").trim() === "on",
  };
}

/** Mobile-safe fallbacks (issue #91: background-attachment:fixed is unreliable on mobile and
 * parallax/reveal animations drain constrained devices — the effect degrades instead of
 * disappearing, so a small-screen owner still sees the treatment). */
export function fxForViewport(config: StorefrontFxConfig, device: PlaygroundDevice): StorefrontFxConfig {
  if (device !== "mobile") return config;
  const mobile = { ...config };
  if (mobile.parallax !== "off") mobile.parallax = "off";                  // C: parallax off on small screens
  if (mobile.layeredDepth === "noticeable") mobile.layeredDepth = "subtle"; // D: fewer/lighter layers on mobile
  return mobile;
}

/** Reduced-motion / owner-disabled movement policy. Visual treatments (colour, imagery,
 * layout) survive — only scroll-driven or animated behaviour is neutralised, and reveal is
 * forced off absolutely so content can never stay hidden from a reduced-motion visitor. */
export function applyMotionPolicy(config: StorefrontFxConfig, quiet: boolean): StorefrontFxConfig {
  if (!quiet) return config;
  return { ...config, reveal: "off", parallax: "off" };
}

export interface PlaygroundPreset {
  id: string;
  /** admin-i18n keys — labels/descriptions resolve through t() in the component. */
  labelKey: string;
  descKey: string;
  /** Decorative swatch (gradient endpoints + optional stacked-layer count) shown on the preset card. */
  thumb: { from: string; to: string; layers?: number };
  /** Applied on top of FX_DEFAULTS when the owner selects the preset. */
  config: Partial<StorefrontFxConfig>;
}

/** The four ready-made combinations from the issue. Selecting one only updates the local
 * preview — publishing is a separate, deliberate action. */
export const FX_PRESETS: readonly PlaygroundPreset[] = [
  {
    id: "minimal",
    labelKey: "fx.preset.minimal.label",
    descKey: "fx.preset.minimal.desc",
    thumb: { from: "#2a2a30", to: "#17171a" },
    // Example A (the static baseline) plus restrained card/button feedback.
    config: { cardFeedback: "restrained" },
  },
  {
    id: "elegant-depth",
    labelKey: "fx.preset.elegantDepth.label",
    descKey: "fx.preset.elegantDepth.desc",
    thumb: { from: "#3b2a63", to: "#0b0b0d" },
    // Example B at low intensity with a readability overlay.
    config: { fixedBackdrop: "subtle", overlayStrength: 55 },
  },
  {
    id: "modern-motion",
    labelKey: "fx.preset.modernMotion.label",
    descKey: "fx.preset.modernMotion.desc",
    thumb: { from: "#1e1b4b", to: "#4c1d95" },
    // Example E + subtle F (fade-only) + restrained G.
    config: { ambient: "subtle", reveal: "fade", cardFeedback: "restrained" },
  },
  {
    id: "bold-showcase",
    labelKey: "fx.preset.boldShowcase.label",
    descKey: "fx.preset.boldShowcase.desc",
    thumb: { from: "#7c2d12", to: "#1c1917", layers: 3 },
    // Example D + H; scroll reveal stays available as an optional extra.
    config: { layeredDepth: "noticeable", showcaseHero: true },
  },
];
