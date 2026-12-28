"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { t, type PublicLang } from "@/lib/public-i18n";

/**
 * Issue #37 — accessible lightbox for owner-managed gallery blocks.
 * Keyboard: Enter/Space on a tile opens (native button), Esc closes, ←/→ page
 * through images; focus returns to the opening tile on close. No dependencies.
 */
export function BlockGallery({ items, lang }: { items: { src: string; alt: string }[]; lang: PublicLang }) {
  const [open, setOpen] = useState<number | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const openAt = (i: number) => {
    triggerRef.current = document.activeElement as HTMLElement | null;
    setOpen(i);
  };
  const close = useCallback(() => {
    setOpen(null);
    // restore focus to the tile that opened the lightbox (keyboard users land back where they started)
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);
  const step = useCallback((d: number) => {
    setOpen((cur) => (cur === null ? cur : (((cur + d) % items.length) + items.length) % items.length));
  }, [items.length]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, step]);

  useEffect(() => {
    if (open !== null) closeRef.current?.focus();
  }, [open]);

  if (items.length === 0) return null;

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {items.map((it, i) => (
          <button
            key={i}
            type="button"
            onClick={() => openAt(i)}
            className="group relative rounded-xl overflow-hidden border border-edge bg-panel block p-0 text-left"
            aria-label={`${it.alt} — ${i + 1}/${items.length}`}
          >
            <Image src={it.src} alt={it.alt} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="w-full aspect-[4/3] object-cover group-hover:opacity-90 transition-opacity" />
          </button>
        ))}
      </div>

      {open !== null && (
        <div
          className="fixed inset-0 z-50 bg-ink/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={items[open]?.alt || t(lang, "photo.fallbackAlt")}
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label={t(lang, "photo.close")}
            className="absolute top-4 right-4 w-10 h-10 rounded-full border border-edge bg-panel/80 text-on-ink hover:border-volt/60 transition-colors"
          >✕</button>
          {items.length > 1 && (
            <>
              <button type="button" onClick={() => step(-1)} aria-label={t(lang, "photo.prev")}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full border border-edge bg-panel/80 text-on-ink hover:border-volt/60 transition-colors">‹</button>
              <button type="button" onClick={() => step(1)} aria-label={t(lang, "photo.next")}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full border border-edge bg-panel/80 text-on-ink hover:border-volt/60 transition-colors">›</button>
            </>
          )}
          <Image src={items[open]?.src} alt={items[open]?.alt ?? ""} sizes="(max-width: 768px) 100vw, 80vw" className="max-h-[85vh] max-w-full object-contain rounded-xl" />
        </div>
      )}
    </>
  );
}