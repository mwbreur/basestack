"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { t, type PublicLang } from "@/lib/public-i18n";
import { cardCls } from "@/lib/ui";

/**
 * News article card that expands on click. Long bodies are line-clamped in the grid, so the
 * whole card is a button opening a native <dialog> with the full image, title and body —
 * Esc/backdrop close come free from the platform. The trigger keeps keyboard focus semantics
 * (real <button>) and screen readers get an explicit "read article" label per locale.
 */
export function NewsCard({ lang, imageSrc, title, dateLabel, body }: {
  lang: PublicLang;
  imageSrc: string | null;
  title: string;
  dateLabel: string;
  body?: string | null;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  // The <dialog> portals to <body>: FxReveal puts transition transforms on .news-grid > * (the
  // card's parent), and ANY transformed ancestor becomes the containing block for the dialog's
  // fixed positioning — mid-transition that re-anchors the modal over the clicked card instead of
  // the viewport ("page top covers the item"). A body-level portal is never affected by ancestors.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = () => dlg.current?.showModal();

  return (
    <>
      <button type="button" onClick={open}
        aria-label={`${t(lang, "news.readArticle")}: ${title}`}
        className="block w-full text-left rounded-xl border border-edge bg-panel overflow-hidden transition-colors hover:border-volt/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt cursor-pointer group">
        {imageSrc && (
          <Image src={imageSrc} alt="" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="w-full h-40 object-cover" />
        )}
        <div className="p-4">
          <div className="text-xs text-body/70 mb-1">{dateLabel}</div>
          <h3 className="font-display font-semibold text-on-ink group-hover:text-volt transition-colors">{title}</h3>
          {body && <p className="mt-1 text-sm text-body line-clamp-3">{body}</p>}
          <span className="mt-2 inline-block text-xs font-semibold text-volt">{t(lang, "news.readMore")} →</span>
        </div>
      </button>

      {mounted && createPortal(
        <dialog ref={dlg} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}
          // cardCls is the canonical card primitive (design-token drift guard); .news-dialog in
          // globals.css drops its padding for the modal frame — see the wizard block there.
          className={`${cardCls} news-dialog m-auto w-[min(42rem,92vw)] max-h-[85vh] overflow-y-auto text-on-ink backdrop:bg-ink/80`}>
          <div className="sticky top-0 flex items-center justify-between gap-3 border-b border-edge bg-panel/95 backdrop-blur px-4 py-3 z-10">
            <span className="text-xs text-body/70">{dateLabel}</span>
            <button type="button" onClick={() => dlg.current?.close()}
              className="px-3 py-1.5 text-sm rounded-lg bg-volt-action hover:bg-volt-dim text-white font-semibold transition-colors">
              {t(lang, "news.close")}
            </button>
          </div>
          {imageSrc && (
            <Image src={imageSrc} alt="" sizes="(min-width: 1024px) 60vw, 92vw" className="w-full max-h-[45vh] object-cover" />
          )}
          <div className="p-5">
            <h3 className="font-display font-bold text-xl text-on-ink [text-wrap:balance]">{title}</h3>
            {body && <div className="mt-3 text-sm text-body leading-relaxed whitespace-pre-line">{body}</div>}
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}