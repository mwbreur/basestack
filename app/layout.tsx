import { Inter, Chakra_Petch } from "next/font/google";
import type { Metadata } from "next";
import { site } from "@/lib/site";
import { getSetting } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { getPublicLang } from "@/lib/public-i18n";
import ChunkRecovery from "@/components/ChunkRecovery";
import { THEME_PRESETS, THEME_PRESET_KEY } from "@/lib/theme-presets";

// Issue #24 (§6): compact map (colors only) embedded in the pre-hydration boot script below.
const PRESET_BOOT = `(function(){try{var id=localStorage.getItem(${JSON.stringify(THEME_PRESET_KEY)});if(!id)return;var P=${JSON.stringify(Object.fromEntries(Object.entries(THEME_PRESETS).map(([k, p]) => [k, { v: p.volt, d: p.voltDim }])))};var s=document.documentElement.style;if(P[id]){s.setProperty("--color-volt",P[id].v);s.setProperty("--color-volt-dim",P[id].d);}else{s.removeProperty("--color-volt");s.removeProperty("--color-volt-dim");}}catch(e){}})();`;

// Contact details and branding are edited live in admin, so the metadata must never be cached.
export const dynamic = "force-dynamic";
import "./globals.css";

/* Self-hosted at build time — no runtime Google Fonts dependency. */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const chakra = Chakra_Petch({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-chakra", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const faviconRel = getSetting("brand_favicon");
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
  // Owner-overridable palette (defaults live in globals.css). :root vars drive the whole theme.
  const overrides = (["theme_volt", "theme_ink", "theme_panel", "theme_edge"] as const).map((key, i) => {
    const cssVar = ["--volt", "--ink", "--panel", "--edge"][i];
    return [cssVar, getSetting(key) || ""] as const;
  }).filter(([, val]) => val);
  const themeStyle = overrides.length ? (Object.fromEntries(overrides) as React.CSSProperties) : undefined;
  return (
    <html lang={lang}>
      <body className={`${inter.variable} ${chakra.variable} bg-ink text-white antialiased`} style={themeStyle}>
        {/* Issue #24 (§6): replay the stored accent preset synchronously pre-hydration (first child of
            <body>) so a saved choice never flashes the default palette. Mirrors CookieNotice's consent-read pattern. */}
        <script dangerouslySetInnerHTML={{ __html: PRESET_BOOT }} />
        <ChunkRecovery />
        {children}
      </body>
    </html>
  );
}