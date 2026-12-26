"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Owner report 2026-12-26: clicking a bike in the home marquee while scrolled down opened the detail
 * page already scrolled — Next's App Router preserves scrollY across client-side <Link> navigations,
 * so the new page lands mid-content with its hero photo top hidden under the sticky header ("the top
 * of the screen is covering the top of the product photo"). Every route change starts at the top;
 * in-page hash targets (#section) are left alone so anchor scrolling still works.
 */
export default function ScrollToTop() {
  const pathname = usePathname();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}