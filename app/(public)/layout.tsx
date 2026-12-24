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
import { presentation } from "@/lib/presentation";

// hours + news are edited in admin and must show up immediately — never cache this chrome
export const dynamic = "force-dynamic";

/** Public-site chrome: desktop top nav, mobile bottom tab bar, footer.
 *  Issue #40: the visitor's language (cookie) is resolved once here and threaded
 *  through every chrome component so the whole shell re-renders per locale. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const lang = await getPublicLang();
  // Issue #36: owner-curated header/hero presentation — resolved per request like announcements.
  const present = presentation();
  return (
    <>
      {/* Issue #38B: owner-managed announcement — rendered above the nav in normal flow so it
          pushes content down instead of overlaying the sticky header or the fixed mobile tab bar. */}
      <AnnouncementStrip />
      {/* Always pass a fully-prefixed URL: Next does not prefix raw <img src> attributes. */}
      <TopNav phone={site.phone} siteName={site.name} logoSrc={(() => { const rel = getSetting("brand_logo"); return rel ? mediaUrl(rel) : absPath("/logo.jpeg"); })()} lang={lang} localeApi={absPath("/api/locale")} headerClass={present.headerClass} scrollSolidClass={present.scrollSolidClass} />
      <main className="min-h-screen pb-safe">{children}</main>
      <Footer lang={lang} />
      <div className="h-16 md:hidden" /> {/* spacer so the fixed tab bar never covers footer content */}
      <MobileTabBar lang={lang} />
      <CookieNotice lang={lang} />
      <FloatingWhatsApp lang={lang} />
      {/* Issue #38A: schema.org LocalBusiness identity on every public URL */}
      <LocalBusinessJsonLd />
    </>
  );
}
