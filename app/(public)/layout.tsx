import { TopNav, MobileTabBar } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { CookieNotice } from "@/components/CookieNotice";
import { FloatingWhatsApp } from "@/components/FloatingWhatsApp";
import { site } from "@/lib/site";
import { getSetting } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";

// hours + news are edited in admin and must show up immediately — never cache this chrome
export const dynamic = "force-dynamic";

/** Public-site chrome: desktop top nav, mobile bottom tab bar, footer. */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Always pass a fully-prefixed URL: Next does not prefix raw <img src> attributes. */}
      <TopNav phone={site.phone} siteName={site.name} logoSrc={(() => { const rel = getSetting("brand_logo"); return rel ? mediaUrl(rel) : absPath("/logo.jpeg"); })()} />
      <main className="min-h-screen pb-safe">{children}</main>
      <Footer />
      <div className="h-16 md:hidden" /> {/* spacer so the fixed tab bar never covers footer content */}
      <MobileTabBar />
      <CookieNotice />
      <FloatingWhatsApp />
    </>
  );
}