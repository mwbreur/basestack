"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type PublicLang } from "@/lib/public-i18n";
import { LangSwitch } from "@/components/LangSwitch";

interface Tab { href: string; key: Parameters<typeof t>[1]; icon: string; /** admin module that hides this entry (issue #24 §5) — hidden, never removed: the route keeps working */ module?: string }
const TABS: Tab[] = [
  { href: "/", key: "nav.home", icon: "M3 12l9-9 9 9M5 10v10h14V10" },
  { href: "/motoren", key: "nav.bikes", icon: "M12 6v6l4 2M12 22a8 8 0 100-16 8 8 0 000 16z" },
  { href: "/inkoop", key: "nav.buy", icon: "M12 5v14M5 12h14", module: "inkoop" },
  { href: "/onderhoud", key: "nav.service", icon: "M14 7l-6 6a3 3 0 104 4l6-6M13 5l2 2 3-3-2-2z" },
  { href: "/contact", key: "nav.contact", icon: "M4 5h16v12H7l-3 3z" },
];
/** Issue #24 §5: entries whose admin module is disabled are hidden from the chrome, not removed —
 *  direct URLs still resolve (only the nav links disappear). Resolved per request in app/(public)/layout.tsx. */
const visibleTabs = (tabs: Tab[], disabledModules?: readonly string[]) =>
  disabledModules?.length ? tabs.filter((tab) => !tab.module || !disabledModules.includes(tab.module)) : tabs;

/** Fixed bottom tab bar — visible on mobile only (md:hidden). */
export function MobileTabBar({ lang, disabledModules, showroom = false }: { lang: PublicLang; disabledModules?: readonly string[]; showroom?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className={`fixed bottom-0 inset-x-0 z-50 ${showroom ? "lg:hidden" : "md:hidden"} border-t border-edge bg-ink/95 backdrop-blur border-t-edge`}>
      <div className={showroom ? "flex" : "grid grid-cols-5"}>
        {visibleTabs(TABS, disabledModules).map((tab) => {
          const active = tab.href === "/" ? pathname === "/" : pathname?.startsWith(tab.href);
          return (
            <Link key={tab.href} href={tab.href}
              className={`flex ${showroom ? "flex-1" : ""} flex-col items-center gap-1 py-2.5 text-[10px] font-medium min-h-[56px] justify-center
                ${active ? "text-volt" : "text-body"}`}>
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={tab.icon} /></svg>
              {t(lang, tab.key)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Desktop top navigation bar. */
export function TopNav({ phone, siteName, logoSrc, lang, localeApi, headerClass, scrollSolidClass, disabledModules, showroom = false, logoWidth }: {
  showroom?: boolean;
  phone: string; siteName: string; logoSrc: string | null; lang: PublicLang; localeApi: string;
  /** Issue #36: server-resolved class set for the header (style + stickiness + contrast guard). */
  headerClass?: string;
  /** When provided, the header swaps to these classes after the visitor scrolls past ~half a
   * viewport (client-only effect); undefined keeps the static server-rendered classes. */
  scrollSolidClass?: string;
  /** Issue #24 §5: admin-disabled modules whose chrome entries are hidden (routes keep working). */
  disabledModules?: readonly string[];
  /** Wizard step 2: owner-set logo width in px (brand_logo_width); 0/undefined keeps the round avatar. */
  logoWidth?: number;
}) {
  const pathname = usePathname();
  // Issue #36: optional transparent → solid swap on scroll. State lives in React so a navigation
  // re-render can't desync it; the swap is an instant class change (no animation), so users with
  // prefers-reduced-motion get zero motion by construction.
  const [scrolled, setScrolled] = useState(false);
  // Wizard logo sizing must never turn the sticky bar into a content-swallowing slab (bike-detail
  // overlap report 2026-12-26): once the visitor scrolls past the top strip, a wide owner logo
  // collapses back to the round avatar and the centered shell returns to one row.
  const [compactBrand, setCompactBrand] = useState(false);
  useEffect(() => {
    if (!logoWidth) return; // default avatar is already compact — zero listeners
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setCompactBrand(window.scrollY > 24));
    };
    onScroll(); // reflect restored scroll position on refresh/deep-link
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); };
  }, [logoWidth]);
  useEffect(() => {
    if (!scrollSolidClass) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const threshold = Math.max(140, window.innerHeight * 0.6);
        setScrolled(window.scrollY > threshold);
      });
    };
    onScroll(); // reflect initial position (e.g. restored scroll on refresh)
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); };
  }, [scrollSolidClass]);
  const headerClassName = scrolled && scrollSolidClass ? scrollSolidClass : headerClass ?? "sticky top-0 z-40 bg-ink/90 backdrop-blur border-b border-edge";
  return (
    <header className={headerClassName}>
      {/* "nav-shell"/"nav-phone" are storefront-wizard hooks: [data-header="centered"] stacks the
          shell, [data-header="minimal"] hides the phone chip (see globals.css). */}
      <div className={showroom ? "showroom-nav mx-auto max-w-[90rem] px-4 md:px-8 min-h-16 flex items-center justify-between gap-3" : `nav-shell${compactBrand ? " nav-collapsed" : ""} mx-auto max-w-6xl px-4 h-16 flex items-center justify-between`}>
        <Link href="/" aria-label={`${siteName} — home`} className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showroom ? (logoSrc ? <img src={logoSrc} alt="" className="max-w-40 sm:max-w-56 h-10 object-contain object-left" /> :
            <span className="showroom-wordmark">{siteName.toLowerCase() === "motoschurink" ? <>MOTO<span className="text-volt">SCHURINK</span></> : siteName}</span>) :
            <img src={logoSrc ?? "/logo.jpeg"} alt="" className={`brand-logo rounded-full object-cover ${logoWidth && !compactBrand ? "" : "h-11 w-11"}`}
              style={logoWidth && !compactBrand ? { width: logoWidth, height: "auto" } : undefined} />}
        </Link>
        <nav className={`${showroom ? "hidden lg:flex" : "hidden md:flex"} items-center gap-1`}>
          {visibleTabs(TABS.slice(1), disabledModules).map((tab) => (
            <Link key={tab.href} href={tab.href}
              className={`px-3 py-2 text-sm rounded-lg transition-colors ${pathname?.startsWith(tab.href) ? "text-volt" : "text-body hover:text-on-ink"}`}>
              {showroom && tab.href === "/inkoop" ? t(lang, "showroom.sell") : t(lang, tab.key)}
            </Link>
          ))}
            {showroom ? <Link href="/contact" className="showroom-contact">{t(lang, "showroom.contact")}</Link> : <a href={`tel:${phone.replace(/\s/g, "")}`}
            className="nav-phone ml-2 px-4 py-2 text-sm rounded-lg bg-volt/10 text-volt border border-volt/30 hover:bg-volt/20 transition-colors">
            {phone}
          </a>}
        </nav>
        <div className="flex items-center gap-2 md:ml-0 ml-auto">
          <Link href="/motoren" className={`${showroom ? "lg:hidden" : "md:hidden"} px-3 py-2 text-sm rounded-lg bg-volt-action text-white glow-volt font-semibold`}>
            {t(lang, "nav.mobileCta")}
          </Link>
          {/* Issue #40: visitor language switcher — reachable on desktop and mobile navigation */}
          <LangSwitch lang={lang} localeApi={localeApi} />
        </div>
      </div>
    </header>
  );
}