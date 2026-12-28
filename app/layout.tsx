import { Inter, Chakra_Petch } from "next/font/google";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { site } from "@/lib/site";
import { getSetting } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { getPublicLang } from "@/lib/public-i18n";
import ChunkRecovery from "@/components/ChunkRecovery";
import ScrollToTop from "@/components/ScrollToTop";
import { THEME_PRESETS, THEME_PRESET_KEY, PRESET_VARS } from "@/lib/theme-presets";
import { resolveStorefrontFx, applyMotionPolicy } from "@/lib/storefront-playground";
import { WIZPREVIEW_COOKIE, parseWizardPreview, sanitizeItemDisplay, sanitizeLayout, layoutVars, LAYOUT_KEYS } from "@/lib/storefront-wizard";
import { resolveBrandingNow } from "@/lib/preview-branding";
import { publishThemeVars, onInkSetting } from "@/lib/storefront-themes";
import { FxReveal } from "@/components/FxReveal";

// Issue #24 (§6): compact color map embedded in the pre-hydration boot script below.
const BOOT_PRESETS = Object.fromEntries(
  Object.entries(THEME_PRESETS).map(([k, p]) => [k, { v: p.volt, d: p.voltDim, p: p.palette }])
);
const PRESET_BOOT = `(function(){try{var id=localStorage.getItem(${JSON.stringify(THEME_PRESET_KEY)});if(!id)return;var P=${JSON.stringify(BOOT_PRESETS)};var K=${JSON.stringify(PRESET_VARS)};var s=document.documentElement.style;var e=P[id];if(e){s.setProperty("--color-volt",e.v,"important");s.setProperty("--color-volt-dim",e.d,"important");if(e.p)for(var k in e.p)s.setProperty(k,e.p[k],"important");}else{s.removeProperty("--color-volt");s.removeProperty("--color-volt-dim");K.forEach(function(k){s.removeProperty(k);});}}catch(e){}})();`;

// Contact details and branding are edited live in admin, so the metadata must never be cached.
export const dynamic = "force-dynamic";
import "./globals.css";

/* Self-hosted at build time — no runtime Google Fonts dependency. */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const chakra = Chakra_Petch({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-chakra", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  // Wizard live-preview (owner request 2026-12-29): the favicon pick rides the wizpreview cookie, so
  // even the browser-tab icon previews the draft before publishing. Validated against disk upstream.
  const branding = await resolveBrandingNow();
  const faviconRel = branding.favicon;
  // The uploaded logo is served from /uploads, but a custom favicon cannot be trusted as an icon — only use it when set.
  const faviconUrl = faviconRel ? mediaUrl(faviconRel) : absPath("/favicon.ico");
  return {
    title: `${site.name} — ${site.tagline}`,
    description: `${site.address.street}, ${site.address.zip} ${site.address.city} · Tel: ${site.phone}. ${site.tagline}`,
    icons: { icon: faviconUrl },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Issue #40: the html lang attribute follows the visitor's public-site locale.
  const lang = await getPublicLang();
  // Wizard live-preview (Admin ▸ Settings ▸ Storefront appearance): the wizard's preview frame sets a
  // session cookie (wizpreview=<encoded draft>) and reloads the REAL site in an iframe — this request
  // then renders that draft instead of the stored settings. Cookie-based because Next does not pass
  // searchParams to the root layout. Every field rides the same validators a publish uses, so the
  // preview shows exactly what publishing would produce. Cosmetic only; garbage → published site.
  const preview = parseWizardPreview((await cookies()).get(WIZPREVIEW_COOKIE)?.value);
  // Owner-overridable palette (defaults live in globals.css). :root vars drive the whole theme.
  const overrides = (["theme_volt", "theme_ink", "theme_panel", "theme_edge", "theme_accent", "theme_onink"] as const).map((key, i) => {
    // Must be the @theme token names — Tailwind utilities resolve var(--color-*);
    // short names like --volt were never read by anything (override was a no-op).
    const cssVar = ["--color-volt", "--color-ink", "--color-panel", "--color-edge", "--color-volt-action", "--color-on-ink"][i];
    return [cssVar, getSetting(key) || ""] as const;
  }).filter(([, val]) => val);
  const themeStyle = overrides.length ? (Object.fromEntries(overrides) as React.CSSProperties) : undefined;
  // A draft preview swaps the palette through the SAME bridge a publish uses: custom mode writes the
  // five override vars directly; a theme id resolves via publishThemeVars (classic → "" everywhere →
  // stylesheet defaults return). Unknown ids resolve to nothing → defaults, never a crash.
  const previewPaletteStyle = (() => {
    if (!preview) return themeStyle;
    const varFor: Record<string, string> = { theme_volt: "--color-volt", theme_ink: "--color-ink", theme_panel: "--color-panel", theme_edge: "--color-edge", theme_accent: "--color-volt-action", theme_onink: "--color-on-ink" };
    const pairs: readonly (readonly [string, string])[] = preview.colors.mode === "custom"
      ? [["theme_volt", preview.colors.custom.volt], ["theme_ink", preview.colors.custom.ink], ["theme_panel", preview.colors.custom.panel], ["theme_edge", preview.colors.custom.edge], ["theme_accent", preview.colors.custom.accent], ["theme_onink", onInkSetting(preview.colors.custom.ink)]]
      : publishThemeVars(preview.themeId || "classic");
    const entries = pairs.filter(([, v]) => v).map(([k, v]) => [varFor[k], v] as [string, string]);
    return entries.length ? (Object.fromEntries(entries) as React.CSSProperties) : undefined;
  })();
  // Storefront appearance (Admin ▸ Settings): effects ride the fx_* settings keys, structure rides
  // the layout_* keys. Both resolve per request and land on <body> as data attributes + CSS vars —
  // globals.css turns them into the actual treatments. Owner no-motion flag wins over everything.
  const fx = resolveStorefrontFx((k) => getSetting(k) || undefined);
  // Draft preview: same motion policy, draft values. Parallax/depth/backdrop now reach <body> too —
  // they used to be published-but-unconsumed settings (the "options don't reflect" complaint).
  const effects = preview ? applyMotionPolicy(preview.effects, preview.effects.motionOff) : applyMotionPolicy(fx.config, fx.motionOff);
  const layout = sanitizeLayout({
    header: getSetting(LAYOUT_KEYS.header),
    grid: getSetting(LAYOUT_KEYS.grid),
    mobileCols: getSetting(LAYOUT_KEYS.mobileCols),
    container: getSetting(LAYOUT_KEYS.container),
    radius: getSetting(LAYOUT_KEYS.radius),
  });
  const effLayout = preview ? preview.layout : layout;
  return (
    <html lang={lang}>
      <body
        className={`${inter.variable} ${chakra.variable} bg-ink text-on-ink antialiased`}
        data-header={effLayout.header}
        data-grid={String(effLayout.grid)}
        data-fx-reveal={effects.reveal}
        data-fx-ambient={effects.ambient}
        data-fx-parallax={effects.parallax}
        data-fx-depth={effects.layeredDepth}
        data-fx-backdrop={effects.fixedBackdrop}
        data-card-feedback={effects.cardFeedback}
        data-showcase={effects.showcaseHero ? "on" : "off"}
        data-item-display={preview ? preview.display : sanitizeItemDisplay(getSetting("fx_display"))}
        style={{ "--fx-scrim": String(effects.overlayStrength), ...previewPaletteStyle, ...(layoutVars(effLayout) as React.CSSProperties) } as React.CSSProperties}>
        {/* Issue #24 (§6): replay the stored accent preset synchronously pre-hydration (first child of
            <body>) so a saved choice never flashes the default palette. Mirrors CookieNotice's consent-read pattern. */}
        <script dangerouslySetInnerHTML={{ __html: PRESET_BOOT }} />
        <FxReveal reveal={effects.reveal} />
        <ChunkRecovery />
        {/* Owner report 2026-12-26: App Router keeps scrollY across client nav — a marquee click while
            scrolled opened detail pages mid-content. Reset to top on every route change. */}
        <ScrollToTop />
        {children}
      </body>
    </html>
  );
}