"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { t, type PublicLang } from "@/lib/public-i18n";
import { LangSwitch } from "@/components/LangSwitch";

const TABS = [
  { href: "/", key: "nav.home", icon: "M3 12l9-9 9 9M5 10v10h14V10" },
  { href: "/motoren", key: "nav.bikes", icon: "M12 6v6l4 2M12 22a8 8 0 100-16 8 8 0 000 16z" },
  { href: "/inkoop", key: "nav.buy", icon: "M12 5v14M5 12h14" },
  { href: "/onderhoud", key: "nav.service", icon: "M14 7l-6 6a3 3 0 104 4l6-6M13 5l2 2 3-3-2-2z" },
  { href: "/contact", key: "nav.contact", icon: "M4 5h16v12H7l-3 3z" },
];

/** Fixed bottom tab bar — visible on mobile only (md:hidden). */
export function MobileTabBar({ lang }: { lang: PublicLang }) {
  const pathname = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-50 md:hidden border-t border-edge bg-ink/95 backdrop-blur border-t-edge">
      <div className="grid grid-cols-5">
        {TABS.map((tab) => {
          const active = tab.href === "/" ? pathname === "/" : pathname?.startsWith(tab.href);
          return (
            <Link key={tab.href} href={tab.href}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium min-h-[56px] justify-center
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
export function TopNav({ phone, siteName, logoSrc, lang, localeApi, headerClass, scrollSolidClass }: {
  phone: string; siteName: string; logoSrc: string | null; lang: PublicLang; localeApi: string;
  /** Issue #36: server-resolved class set for the header (style + stickiness + contrast guard). */
  headerClass?: string;
  /** When provided, the header swaps to these classes after the visitor scrolls past ~half a
   * viewport (client-only effect); undefined keeps the static server-rendered classes. */
  scrollSolidClass?: string;
}) {
  const pathname = usePathname();
  // Issue #36: optional transparent → solid swap on scroll. State lives in React so a navigation
  // re-render can't desync it; the swap is an instant class change (no animation), so users with
  // prefers-reduced-motion get zero motion by construction.
  const [scrolled, setScrolled] = useState(false);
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
      <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between">
        <Link href="/" aria-label={`${siteName} — home`} className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc ?? "/logo.jpeg"} alt="" className="h-11 w-11 rounded-full object-cover" />
        </Link>
        <nav className="hidden md:flex items-center gap-1">
          {TABS.slice(1).map((tab) => (
            <Link key={tab.href} href={tab.href}
              className={`px-3 py-2 text-sm rounded-lg transition-colors ${pathname?.startsWith(tab.href) ? "text-volt" : "text-body hover:text-white"}`}>
              {t(lang, tab.key)}
            </Link>
          ))}
          <a href={`tel:${phone.replace(/\s/g, "")}`}
            className="ml-2 px-4 py-2 text-sm rounded-lg bg-volt/10 text-volt border border-volt/30 hover:bg-volt/20 transition-colors">
            {phone}
          </a>
        </nav>
        <div className="flex items-center gap-2 md:ml-0 ml-auto">
          <Link href="/motoren" className="md:hidden px-3 py-2 text-sm rounded-lg bg-volt text-white glow-volt font-semibold">
            {t(lang, "nav.mobileCta")}
          </Link>
          {/* Issue #40: visitor language switcher — reachable on desktop and mobile navigation */}
          <LangSwitch lang={lang} localeApi={localeApi} />
        </div>
      </div>
    </header>
  );
}