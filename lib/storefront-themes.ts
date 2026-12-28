/** Issue #98 — multi-theme Storefront gallery: the dealership identities as full token palettes.
 *  Six since 2026-12-28 (owner requests): classic, showroom, motorsport, minimal, britannia +
 *  gouda, each also carrying a one-click layout bundle (see QuickThemeBundle).
 *
 * Plain module (no "use client", no lib/db import) so scripts/test-storefront-themes.mjs can unit-test
 * every palette, the contrast contract and the id sanitiser without a server — same pattern as
 * lib/storefront-playground.ts.
 *
 * Token roles follow docs/custom-theme-guide.md §1:
 *   ink (page bg) · panel/card (raised surfaces) · edge (borders) · volt (accent/links/focus)
 *   volt-dim (volt hover) · volt-action (button backgrounds, white text) · body (secondary text)
 *
 * Contrast contract (computed + asserted here in `validateTheme` and by the test):
 *   body-on-ink ≥ 4.5 · white-on-volt-action ≥ 4.0 · volt-on-ink ≥ 3.0 · body-on-panel ≥ 4.5
 * (the guide's button table additionally wants white-on-volt-action ≥ 4.5 — every palette below
 * clears 4.5 as well, so both readings hold).
 *
 * PUBLISH BRIDGE (deliberate, until PR #93's full storefront-theme system merges):
 * app/layout.tsx renders SIX settings as inline <body> vars — theme_volt/theme_ink/
 * theme_panel/theme_edge/theme_accent/theme_onink → --color-volt/--color-ink/--color-panel/
 * --color-edge/--color-volt-action/--color-on-ink. The publish path therefore writes those six
 * keys from the selected palette (classic publishes "" for all six so the globals.css defaults
 * return); the wizard's custom-colour mode writes theme_accent from the owner's fifth bar and
 * DERIVES theme_onink from the chosen ink (light ink → dark headline text). The remaining roles
 * (volt-dim, body, card) keep their stylesheet defaults on the public site in this slice —
 * PR #93 will persist/override the full token set; do NOT edit layout.tsx to work around that here.
 * ADMIN ISOLATION: the admin shells pin the shipped dark palette via adminPaletteReset() — a light
 * storefront theme must never repaint the admin UI white-on-white (owner report 2026-12-28). */

export interface StorefrontThemePalette {
  ink: string;
  panel: string;
  card: string;
  edge: string;
  volt: string;
  voltDim: string;
  voltAction: string;
  body: string;
}

/** Owner request 2026-12-28: every identity doubles as a ONE-CLICK quick theme — one publish writes
 *  the palette bridge keys AND a coherent bundle of the already-available layout options (storefront
 *  layout id, header style, hero overlay, stickiness), so switching a theme restyles the whole
 *  storefront in a single click without touching any branding asset (logos/banners/favicon stay put;
 *  the owner adds those later under Huisstijl). Validated below against the same allowed sets the
 *  settings actions enforce, so a bundle can never write a value the public renderer rejects. */
export interface QuickThemeBundle {
  layout: "classic" | "showroom"; // storefront_theme layout id (lib/storefront-theme.ts)
  headerStyle: "solid" | "transparent" | "glass"; // lib/presentation.ts header_style
  heroOverlay: "none" | "subtle" | "strong";      // lib/presentation.ts hero_overlay
  sticky: boolean;                                // header_sticky on/off
}

export interface StorefrontTheme {
  /** lowercase ASCII id — persisted as setSetting("storefront_theme", id) */
  id: string;
  /** admin-i18n keys (merged via /tmp/i18n-add-98.json); resolved through t() in the component */
  labelKey: string;
  descKey: string;
  /** The classic identity is the shipped default and can always be restored. */
  isDefault: boolean;
  palette: Readonly<StorefrontThemePalette>;
  /** One-click layout bundle applied together with the palette by applyQuickThemeAction. */
  quick: QuickThemeBundle;
}

/* ── contrast maths (WCAG 2.x relative luminance / contrast ratio) ─────────────────────── */

function channelLum(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return NaN;
  const n = parseInt(m[1], 16);
  return 0.2126 * channelLum((n >> 16) & 255) + 0.7152 * channelLum((n >> 8) & 255) + 0.0722 * channelLum(n & 255);
}

/** WCAG contrast ratio between two #rrggbb colours (1 … 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  if (Number.isNaN(la) || Number.isNaN(lb)) return NaN;
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** The four contract pairs from docs/custom-theme-guide.md §1 with their minimum ratios. */
export const CONTRAST_CONTRACT: readonly { name: string; min: number; fg: (p: StorefrontThemePalette) => string; bg: (p: StorefrontThemePalette) => string }[] = [
  { name: "body-on-ink", min: 4.5, fg: (p) => p.body, bg: (p) => p.ink },
  { name: "white-on-volt-action", min: 4.0, fg: () => "#ffffff", bg: (p) => p.voltAction },
  { name: "volt-on-ink", min: 3.0, fg: (p) => p.volt, bg: (p) => p.ink },
  { name: "body-on-panel", min: 4.5, fg: (p) => p.body, bg: (p) => p.panel },
];

export interface ContrastViolation { pair: string; ratio: number; min: number }

/** Check one palette against the contract. Returns [] when every pair passes. */
export function validatePalette(p: StorefrontThemePalette): ContrastViolation[] {
  const out: ContrastViolation[] = [];
  for (const c of CONTRAST_CONTRACT) {
    const ratio = contrastRatio(c.fg(p), c.bg(p));
    if (!Number.isFinite(ratio) || ratio < c.min) out.push({ pair: c.name, ratio, min: c.min });
  }
  return out;
}

/* ── the four identities (issue #98 §1-4) ─────────────────────────────────────────────── */

export const STOREFRONT_THEMES: readonly StorefrontTheme[] = [
  {
    id: "showroom",
    labelKey: "fx.theme.showroom.label",
    descKey: "fx.theme.showroom.desc",
    isDefault: false,
    quick: { layout: "showroom", headerStyle: "glass", heroOverlay: "subtle", sticky: true },
    // Showroom / Premium Sport — blue-black night garage, electric sky-blue accent. Deliberately
    // distinct from classic's violet (owner 2026-12-26: the two read as the same scheme). Mirrors
    // the curated "showroom" entry in lib/theme-presets.ts + the globals.css showroom block.
    palette: {
      ink: "#0a0f16",
      panel: "#121a24",
      card: "#121a24",
      edge: "#2b3d52",
      volt: "#38bdf8",
      voltDim: "#0284c7",
      voltAction: "#0369a1", // white text ≈ 5.9:1 (clears the stricter 4.5 rule)
      body: "#b6c2cf",
    },
  },
  {
    id: "classic",
    labelKey: "fx.theme.classic.label",
    descKey: "fx.theme.classic.desc",
    isDefault: true,
    quick: { layout: "classic", headerStyle: "solid", heroOverlay: "strong", sticky: true },
    // Heritage / Classic — THE shipped default; values are byte-identical to the @theme block in
    // app/globals.css so publishing classic (or reset) always restores exactly what a fresh install
    // shows. The issue's warm-ivory/charcoal/forest-green direction is a light-base redesign: the app
    // is dark-only (guide §1) and "classic = shipped defaults exactly" is a hard requirement, so this
    // slice keeps classic as the restorable baseline; the heritage direction lands with PR #93.
    palette: {
      ink: "#0b0b0d",
      panel: "#16161a",
      card: "#16161a",
      edge: "#27272e",
      volt: "#8b5cf6",
      voltDim: "#6d4bd0",
      voltAction: "#7c3aed", // white text ≈ 5.7:1 (globals.css issue #70 comment)
      body: "#a1a1aa",
    },
  },
  {
    id: "motorsport",
    labelKey: "fx.theme.motorsport.label",
    descKey: "fx.theme.motorsport.desc",
    isDefault: false,
    // Transparent race-car header that solidifies on scroll + subtle scrim (the clamp in
    // lib/presentation.ts guarantees readability even before the owner adds a banner).
    quick: { layout: "classic", headerStyle: "transparent", heroOverlay: "subtle", sticky: true },
    // Motorsport / Performance — carbon & graphite surfaces, racing-red accent, technical grey body.
    palette: {
      ink: "#101114",
      panel: "#1b1e24",
      card: "#1b1e24",
      edge: "#2d323b",
      volt: "#ef4444",
      voltDim: "#991b1b",
      voltAction: "#dc2626", // white text ≈ 4.8:1
      body: "#cdd2d9",
    },
  },
  {
    id: "minimal",
    labelKey: "fx.theme.minimal.label",
    descKey: "fx.theme.minimal.desc",
    isDefault: false,
    // Light identity: solid header keeps nav text on the light base honest; strong scrim only
    // tints an owner banner when one exists.
    quick: { layout: "classic", headerStyle: "solid", heroOverlay: "strong", sticky: true },
    // Minimal / Modern — soft off-white page (NOT pure #fff — owner 2026-12-26: pure white read as
    // "just white"), cool grey raised surfaces, navy accent. NOTE (bridge limit): the public site
    // applies volt/ink/panel/edge/accent from settings, so body/volt-dim keep their dark-theme
    // defaults there until PR #93 lands; the draft preview renders the full palette honestly.
    palette: {
      ink: "#f8fafc",
      panel: "#eef2f6",
      card: "#eef2f6",
      edge: "#cbd5e1",
      volt: "#1e40af",
      voltDim: "#172554",
      voltAction: "#1e3a8a", // white text ≈ 9:1
      body: "#334155",
    },
  },
  {
    id: "britannia",
    labelKey: "fx.theme.britannia.label",
    descKey: "fx.theme.britannia.desc",
    isDefault: false,
    // Britannia / Racing Green (owner request 2026-12-28, fifth default identity) — deep green-black
    // surfaces with a bright emerald accent and racing-green button fills. Distinct from all four
    // earlier palettes (violet / sky-blue / red / navy-light). Contrast verified at module load:
    // white-on-volt-action ≈ 5.0:1, body-on-ink ≈ 11.1:1, volt-on-ink ≈ 10.9:1.
    palette: {
      ink: "#0b120d",
      panel: "#131c15",
      card: "#131c15",
      edge: "#26402f",
      volt: "#4ade80",
      voltDim: "#16a34a",
      voltAction: "#15803d", // white text ≈ 5.0:1 (clears the stricter 4.5 rule)
      body: "#bcc9bf",
    },
    // Classic layout with a glass header and a subtle scrim — calm, premium contrast against the
    // green base; the owner can still fine-tune header/hero under Homepage presentatie afterwards.
    quick: { layout: "classic", headerStyle: "glass", heroOverlay: "subtle", sticky: true },
  },
  {
    id: "gouda",
    labelKey: "fx.theme.gouda.label",
    descKey: "fx.theme.gouda.desc",
    isDefault: false,
    // Gouda (owner request 2026-12-28, sixth default identity) — cheese-inspired light theme:
    // white page, warm light-grey raised surfaces, near-black text, gouda-gold accent and a deep
    // rind-brown button fill. The ONLY light identity besides minimal and deliberately distinct:
    // minimal is cool-grey/navy, gouda is warm-grey/gold. Contrast verified at module load:
    // white-on-volt-action ≈ 9.1:1, body-on-ink ≈ 17.5:1, volt-on-ink ≈ 5.0:1, body-on-panel ≈ 14.6:1.
    quick: { layout: "classic", headerStyle: "solid", heroOverlay: "subtle", sticky: true },
    palette: {
      ink: "#ffffff",
      panel: "#f2efe9",
      card: "#f2efe9",
      edge: "#d9d4c7",
      volt: "#b45309",
      voltDim: "#92400e",
      voltAction: "#78350f", // white text ≈ 9.1:1 (clears the stricter 4.5 rule comfortably)
      body: "#1c1917",
    },
  },
];

export const THEME_IDS: readonly string[] = STOREFRONT_THEMES.map((t) => t.id);
export const DEFAULT_THEME_ID = "classic";

export function themeById(id: string): StorefrontTheme | undefined {
  return STOREFRONT_THEMES.find((t) => t.id === id);
}

/** Sanitise a raw storefront_theme form value. Valid ids pass through; ANYTHING else (unknown,
 * empty, garbage, injection attempts) returns null → the action ignores it entirely. */
export function sanitizeStorefrontThemeId(raw: unknown): string | null {
  const v = String(raw ?? "").trim().toLowerCase();
  return THEME_IDS.includes(v) ? v : null;
}

/** Fallback text colour for LIGHT bases that carry no designer-chosen body role (wizard custom mode
 *  / hand-picked Websitekleuren ink): zinc-900 reads as "black" without pure-#000 harshness. */
export const LIGHT_BASE_TEXT = "#18181b";

/** Sixth bridge key: the text colour that must stay readable ON TOP of the ink. Dark inks need no
 *  override ("" → the shipped #ffffff default returns); LIGHT inks (relative luminance > 0.5) flip
 *  to the palette's own body role — or LIGHT_BASE_TEXT when no role exists. Garbage hex → NaN →
 *  treated as dark ("") — an invalid value never reaches settings (golden rule 3). */
export function onInkSetting(ink: string, lightText?: string): string {
  const l = relLuminance(ink);
  if (!Number.isFinite(l) || l <= 0.5) return "";
  return lightText ?? LIGHT_BASE_TEXT;
}

/** Admin shells ((app) + (auth)) pin the SHIPPED DARK palette so publishing a light storefront
 *  theme can never repaint the admin UI white-on-white. Values come from the classic identity —
 *  byte-identical to the globals.css @theme defaults by contract — plus the neutral white on-ink
 *  token, so the reset is exactly "defaults return". Applied as inline vars on the shell wrappers;
 *  CSS custom properties inherit down the DOM, overriding whatever the root layout put on <body>. */
export function adminPaletteReset(): Record<string, string> {
  const d = themeById(DEFAULT_THEME_ID)?.palette ?? STOREFRONT_THEMES[0].palette;
  return {
    "--color-ink": d.ink,
    "--color-panel": d.panel,
    "--color-card": d.card,
    "--color-edge": d.edge,
    "--color-volt": d.volt,
    "--color-volt-dim": d.voltDim,
    "--color-volt-action": d.voltAction,
    "--color-body": d.body,
    "--color-on-ink": "#ffffff",
  };
}

/** The six settings keys layout.tsx renders as inline <body> vars, paired with the values a
 *  publish must write. Classic writes "" for all six → stylesheet defaults return. This is the
 *  deliberate bridge to PR #93 (see header comment); keep in sync with layout.tsx's override list. */
export function publishThemeVars(id: string): readonly [string, string][] {
  const t = themeById(id);
  if (!t) return [];
  const clear = t.isDefault; // classic → "" everywhere, defaults return
  return [
    ["theme_volt", clear ? "" : t.palette.volt],
    ["theme_ink", clear ? "" : t.palette.ink],
    ["theme_panel", clear ? "" : t.palette.panel],
    ["theme_edge", clear ? "" : t.palette.edge],
    ["theme_accent", clear ? "" : t.palette.voltAction],
    ["theme_onink", clear ? "" : onInkSetting(t.palette.ink, t.palette.body)],
  ];
}

/* Module-load guard: every shipped palette must satisfy the contract BEFORE anything can use it —
 * a red palette fails loudly here instead of silently shipping (guide §1: "fix the palette, don't
 * ship and hope"). The test asserts this too, but the guard also protects runtime imports. */
const LAYOUTS = ["classic", "showroom"] as const;
const HEADER_STYLES = ["solid", "transparent", "glass"] as const;
const OVERLAYS = ["none", "subtle", "strong"] as const;
for (const t of STOREFRONT_THEMES) {
  const violations = validatePalette(t.palette);
  if (violations.length > 0) {
    throw new Error(`storefront theme "${t.id}" violates the contrast contract: ${JSON.stringify(violations)}`);
  }
  // One-click bundles may only reference values the public renderers accept (golden rule 3: a bad
  // value must never reach settings — fail at module load instead).
  if (!LAYOUTS.includes(t.quick.layout)) throw new Error(`theme "${t.id}": unknown layout ${t.quick.layout}`);
  if (!HEADER_STYLES.includes(t.quick.headerStyle)) throw new Error(`theme "${t.id}": unknown header style ${t.quick.headerStyle}`);
  if (!OVERLAYS.includes(t.quick.heroOverlay)) throw new Error(`theme "${t.id}": unknown overlay ${t.quick.heroOverlay}`);
}