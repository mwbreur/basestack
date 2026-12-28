"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Owner report 2026-12-28: pressing "Opslaan" anywhere in the admin jumped the page back to the
 * top. The admin shell scrolls inside <main class="... overflow-y-auto">, and every server-action
 * save ends in redirect(<path>?saved=1); the resulting navigation drops the container's scrollTop.
 *
 * Fix: remember the scroll position of the scroll container whenever a form is submitted, and put
 * it back once the post-save render lands. sessionStorage survives BOTH dispatch modes — the
 * JS-intercepted action (query-param swap, no remount needed but scroll still resets) and the
 * plain-POST fallback (full document load in the same tab) — so one mechanism covers everything.
 */
const SCROLL_KEY = (pathname: string) => `basestack:scroll:${pathname}`;

export default function KeepScrollOnSave() {
  const pathname = usePathname();
  // Subscribe to the ?saved=1 flip so the restore effect re-runs exactly when a save completes.
  useSearchParams();

  useEffect(() => {
    const getMain = () => document.querySelector<HTMLElement>("main");

    const onSubmit = () => {
      const y = getMain()?.scrollTop ?? window.scrollY;
      try {
        sessionStorage.setItem(SCROLL_KEY(pathname), String(y));
      } catch {
        /* storage blocked — degrade silently, we just lose the position */
      }
    };
    document.addEventListener("submit", onSubmit, true);

    // Restore on landing after a save (and only then — the entry is consumed once).
    try {
      const raw = sessionStorage.getItem(SCROLL_KEY(pathname));
      if (raw != null) {
        sessionStorage.removeItem(SCROLL_KEY(pathname));
        const y = Number(raw);
        if (Number.isFinite(y) && y > 0) {
          const main = getMain();
          if (main) main.scrollTop = y;
          else window.scrollTo(0, y);
        }
      }
    } catch {
      /* ignore */
    }

    return () => document.removeEventListener("submit", onSubmit, true);
  }, [pathname]);

  return null;
}