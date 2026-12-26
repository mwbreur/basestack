"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { t, type PublicLang } from "@/lib/public-i18n";

export interface LightboxPhoto { id: number; url: string }

/** Photo grid for a bike detail page. Clicking a photo opens an in-page lightbox
 *  with left/right arrows, keyboard navigation and touch swipe through all photos. */
export function BikePhotoLightbox({ photos, label, lang }: { photos: LightboxPhoto[]; label: string; lang: PublicLang }) {
  const [active, setActive] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const touchX = useRef<number | null>(null);

  const close = useCallback(() => setActive(null), []);
  const go = useCallback(
    (delta: number) =>
      setActive((prev) => (prev === null ? null : (prev + delta + photos.length) % photos.length)),
    [photos.length],
  );

  useEffect(() => {
    if (active === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [active, close, go]);

  if (photos.length === 0)
    return (
      <div className="aspect-[4/3] rounded-xl bg-panel border border-edge flex items-center justify-center text-body/50">
        {t(lang, "photo.noPhotos")}
      </div>
    );

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {photos.map((p, i) => (
          <button key={p.id} type="button" onClick={() => setActive(i)}
            aria-label={t(lang, "photo.viewCount", { label, i: String(i + 1), total: String(photos.length) })}
            className="block rounded-xl overflow-hidden border border-edge hover:border-volt/60 transition-colors cursor-zoom-in">
            <Image src={p.url} alt={t(lang, "photo.alt", { label, n: String(i + 1) })} loading={i === 0 ? "eager" : "lazy"} sizes="(max-width: 640px) 50vw, 33vw"
              className="w-full aspect-[4/3] object-cover bg-panel hover:opacity-90 transition-opacity" />
          </button>
        ))}
      </div>

      {active !== null && photos[active] && (
        <div role="dialog" aria-modal="true" aria-label={t(lang, "photo.countLabel", { label, i: String(active + 1), total: String(photos.length) })}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/92 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <button ref={closeRef} type="button" aria-label={t(lang, "photo.close")} onClick={close}
            className="absolute top-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-panel/90 border border-edge text-3xl leading-none text-white hover:border-volt hover:text-volt transition-colors">
            ×
          </button>

          <div className="relative flex w-full max-w-7xl flex-1 items-center justify-center min-h-0"
            onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
            }}>
            <Image src={photos[active].url} alt={t(lang, "photo.alt", { label, n: String(active + 1) })} sizes="(max-width: 768px) 100vw, 85vw"
              className="max-h-[78vh] max-w-full object-contain rounded-xl bg-panel shadow-2xl select-none" />

            {photos.length > 1 && (
              <>
                <button type="button" aria-label={t(lang, "photo.prev")} onClick={() => go(-1)}
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-ink/75 border border-edge/80 text-4xl leading-none text-white hover:border-volt hover:text-volt transition-colors backdrop-blur-sm">
                  ‹
                </button>
                <button type="button" aria-label={t(lang, "photo.next")} onClick={() => go(1)}
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-ink/75 border border-edge/80 text-4xl leading-none text-white hover:border-volt hover:text-volt transition-colors backdrop-blur-sm">
                  ›
                </button>
              </>
            )}
          </div>

          <div className="mt-4 flex flex-col items-center gap-2 text-sm text-body">
            <span>{active + 1} / {photos.length}</span>
            {photos.length > 1 && (
              <div className="flex gap-2">
                {photos.map((p, i) => (
                  <button key={p.id} type="button" aria-label={t(lang, "photo.goTo", { n: String(i + 1) })}
                    onClick={() => setActive(i)}
                    className={`h-1.5 rounded-full transition-all ${i === active ? "w-7 bg-volt-action" : "w-2 bg-white/30 hover:bg-white/60"}`} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
