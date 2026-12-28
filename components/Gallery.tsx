"use client";

import { useRef, useState } from "react";
import Image from "next/image";

/** Swipeable photo gallery (scroll-snap + dots). Client component; photos are media-route URLs. */
export function Gallery({ slides }: { slides: string[] }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [idx, setIdx] = useState(0);
  if (slides.length === 0)
    return <div className="aspect-[4/3] rounded-xl bg-panel border border-edge flex items-center justify-center text-body/50"> Geen foto&apos;s beschikbaar </div>;

  /* Buttons/dots drive the scroll position; idx follows along via onScroll so all input
     methods (touch swipe, mouse drag, wheel, arrows) stay in sync. */
  const go = (i: number) => {
    const el = wrapRef.current;
    if (!el) return;
    const n = ((i % slides.length) + slides.length) % slides.length;
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };
  return (
    <div className="relative rounded-xl overflow-hidden border border-edge">
      <div
        ref={wrapRef}
        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none]"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIdx(Math.min(slides.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
        }}
      >
        {slides.map((src, i) => (
          <Image key={i} src={src} alt={`Foto ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} sizes="100vw"
            className="w-full flex-shrink-0 snap-center aspect-[4/3] object-cover bg-panel" />
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <button aria-label="Vorige foto" onClick={() => go(idx - 1)}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-ink/70 border border-edge text-on-ink/80 hover:text-volt">‹</button>
          <button aria-label="Volgende foto" onClick={() => go(idx + 1)}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-ink/70 border border-edge text-on-ink/80 hover:text-volt">›</button>
          <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1.5">
            {slides.map((_, i) => (
              <button key={i} aria-label={`Ga naar foto ${i + 1}`} onClick={() => go(i)}
                className={`h-1.5 rounded-full transition-all ${i === idx ? "w-6 bg-volt-action" : "w-1.5 bg-white/30"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}