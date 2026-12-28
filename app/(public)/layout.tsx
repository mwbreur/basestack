import { TopNav, MobileTabBar } from "@/components/Nav";
import { AnnouncementStrip } from "@/components/AnnouncementStrip";
import { LocalBusinessJsonLd } from "@/components/LocalBusinessJsonLd";
import { Footer } from "@/components/Footer";
import { CookieNotice } from "@/components/CookieNotice";
import { FloatingWhatsApp } from "@/components/FloatingWhatsApp";
import { site } from "@/lib/site";
import { getSetting } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { getPublicLang } from "@/lib/public-i18n";
import { resolveStorefrontTheme, STOREFRONT_THEME_KEY } from "@/lib/storefront-theme";
import { presentation } from "@/lib/presentation";
import { MODULES, isModuleDisabled } from "@/lib/modules";
import { resolveBrandingNow } from "@/lib/preview-branding";

// hours + news are edited in admin and must show up immediately — never cache this chrome
export const dynamic = "force-dynamic";

/** Public-site chrome: desktop top nav, mobile bottom tab bar, footer.
 *  Issue #40: the visitor's language (cookie) is resolved once here and threaded
 *  through every chrome component so the whole shell re-renders per locale. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const lang = await getPublicLang();
  // Issue #36: owner-curated header/hero presentation — resolved per request like announcements.
  const present = presentation();
  const showroom = resolveStorefrontTheme(getSetting(STOREFRONT_THEME_KEY)) === "showroom";
  // Wizard live-preview (owner request 2026-12-29): logo pick + width ride the wizpreview cookie so
  // step 2 changes show in the concept iframe before publishing. Cookie rels are disk-validated upstream.
  const branding = await resolveBrandingNow();
  const customLogo = branding.logo;
  // Issue #24 §5: chrome entries for admin-disabled modules are hidden (routes keep resolving —
  // only the nav/footer links disappear). Resolved per request so toggles apply immediately.
  const disabledModules = MODULES.filter((m) => isModuleDisabled(m));
  return (
    <div data-storefront-theme={showroom ? "showroom" : "classic"}>
      {/* Issue #38B: owner-managed announcement — rendered above the nav in normal flow so it
          pushes content down instead of overlaying the sticky header or the fixed mobile tab bar. */}
      <AnnouncementStrip lang={lang} />
      {/* Always pass a fully-prefixed URL: Next does not prefix raw <img src> attributes. */}
      {/* Wizard step 2: owner logo width (0/empty = round avatar default). */}
      <TopNav phone={site.phone} siteName={site.name} logoSrc={customLogo ? mediaUrl(customLogo) : showroom ? null : absPath("/logo.jpeg")} showroom={showroom} lang={lang} localeApi={absPath("/api/locale")} headerClass={present.headerClass} scrollSolidClass={present.scrollSolidClass} disabledModules={disabledModules} logoWidth={branding.logoWidth ?? 0} />
      <main className="min-h-screen pb-safe">{children}</main>
      <Footer lang={lang} disabledModules={disabledModules} />
      <div className={showroom ? "h-16 lg:hidden" : "h-16 md:hidden"} /> {/* spacer so the fixed tab bar never covers footer content */}
      <MobileTabBar showroom={showroom} lang={lang} disabledModules={disabledModules} />
      <CookieNotice lang={lang} />
      <FloatingWhatsApp lang={lang} />
      {/* Issue #38A: schema.org LocalBusiness identity on every public URL */}
      <LocalBusinessJsonLd />
    </div>
  );
}
