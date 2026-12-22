"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Home", icon: "M3 12l9-9 9 9M5 10v10h14V10" },
  { href: "/motoren", label: "Motoren", icon: "M12 6v6l4 2M12 22a8 8 0 100-16 8 8 0 000 16z" },
  { href: "/inkoop", label: "Inkoop", icon: "M12 5v14M5 12h14" },
  { href: "/onderhoud", label: "Service", icon: "M14 7l-6 6a3 3 0 104 4l6-6M13 5l2 2 3-3-2-2z" },
  { href: "/contact", label: "Contact", icon: "M4 5h16v12H7l-3 3z" },
];

/** Fixed bottom tab bar — visible on mobile only (md:hidden). */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-50 md:hidden border-t border-edge bg-ink/95 backdrop-blur border-t-edge">
      <div className="grid grid-cols-5">
        {TABS.map((t) => {
          const active = t.href === "/" ? pathname === "/" : pathname?.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium min-h-[56px] justify-center
                ${active ? "text-volt" : "text-body"}`}>
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Desktop top navigation bar. */
export function TopNav({ phone, siteName, logoSrc }: { phone: string; siteName: string; logoSrc: string | null }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 bg-ink/90 backdrop-blur border-b border-edge">
      <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between">
        <Link href="/" aria-label={`${siteName} — home`} className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc ?? "/logo.jpeg"} alt="" className="h-11 w-11 rounded-full object-cover" />
        </Link>
        <nav className="hidden md:flex items-center gap-1">
          {TABS.slice(1).map((t) => (
            <Link key={t.href} href={t.href}
              className={`px-3 py-2 text-sm rounded-lg transition-colors ${pathname?.startsWith(t.href) ? "text-volt" : "text-body hover:text-white"}`}>
              {t.label}
            </Link>
          ))}
          <a href={`tel:${phone.replace(/\s/g, "")}`}
            className="ml-2 px-4 py-2 text-sm rounded-lg bg-volt/10 text-volt border border-volt/30 hover:bg-volt/20 transition-colors">
            {phone}
          </a>
        </nav>
        <Link href="/motoren" className="md:hidden px-3 py-2 text-sm rounded-lg bg-volt text-white glow-volt font-semibold">
          Motoren
        </Link>
      </div>
    </header>
  );
}