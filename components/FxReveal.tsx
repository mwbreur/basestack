"use client";

import { useEffect } from "react";

/**
 * Scroll-reveal for the public site — the consumer side of the fx_reveal setting (Admin ▸
 * Settings ▸ Storefront appearance). Elements start hidden ONLY when this component has run and
 * tagged them, so no-JS visitors and reduced-motion visitors can never lose content: the classes
 * live in globals.css behind .fx-obs, and the effect bails out entirely on prefers-reduced-motion.
 */
const REVEAL_CLASS: Record<string, string> = {
  fade: "fx-fade",
  "fade-up": "fx-fade-up",
  "slide-in": "fx-slide-in",
};

export function FxReveal({ reveal }: { reveal: string }) {
  useEffect(() => {
    const cls = REVEAL_CLASS[reveal];
    if (!cls) return; // "off" or unknown → zero DOM touches, zero risk
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const els = Array.from(
      document.querySelectorAll<HTMLElement>(".shell > section, .news-grid > *, .product-grid > *"),
    );
    if (!els.length) return;
    for (const el of els) el.classList.add("fx-obs", cls);

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("fx-in");
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -5% 0px" },
    );
    for (const el of els) io.observe(el);

    return () => {
      io.disconnect();
      for (const el of els) el.classList.remove("fx-obs", cls, "fx-in");
    };
  }, [reveal]);
  return null;
}