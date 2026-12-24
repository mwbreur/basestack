"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Issue #24 §2 — admin nav link with active state.
 *
 * Client component: usePathname() drives aria-current="page" plus the volt
 * tint so the sidebar / mobile pill bar reflect the current section without a
 * server round-trip per navigation. `className` carries the caller's base
 * (inactive) styling — exactly the classes used before this component
 * existed — so hrefs, labels and visual identity stay untouched; when the
 * link is active, bg-volt/15 text-volt is composed on top.
 */
export default function AdminNavLink({ href, className, children }: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Exact match for the dashboard root; section links also light up on their sub-routes.
  const active = href === "/admin"
    ? pathname === "/admin"
    : !!pathname && (pathname === href || pathname.startsWith(href + "/"));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={active ? `${className} bg-volt/15 text-volt` : className}
    >
      {children}
    </Link>
  );
}
