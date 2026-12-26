"use client";

/** Small top-centre confirmation popup shown after admin saves/applies (owner request 2026-12-26).
 *
 *  Every admin server action returns through lib/actionRedirect(), which flags its target with
 *  ?saved=1. This component watches for that flag — on first load AND on client-side router
 *  navigations (Next's router drives history.pushState/replaceState without emitting events, so
 *  both are wrapped once while mounted). The flag is consumed immediately via replaceState so a
 *  manual refresh never replays the toast. Presentation only: renders nothing until flagged,
 *  touches no form or data, and respects reduced motion by simply not animating. */

import { useEffect, useState } from "react";

const hasSavedFlag = () => new URLSearchParams(window.location.search).has("saved");

export function SaveToast({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      // Consume the flag so refresh/back never replays it.
      const url = new URL(window.location.href);
      url.searchParams.delete("saved");
      window.history.replaceState(window.history.state, "", url.toString());
      setVisible(true);
      clearTimeout(timer);
      timer = setTimeout(() => setVisible(false), 2600);
    };
    if (hasSavedFlag()) show();

    const hist = window.history;
    const origPush = hist.pushState.bind(hist);
    const origReplace = hist.replaceState.bind(hist);
    const onNav = () => { if (hasSavedFlag()) show(); };
    hist.pushState = (...args: Parameters<History["pushState"]>) => { const r = origPush(...args); onNav(); return r; };
    hist.replaceState = (...args: Parameters<History["replaceState"]>) => { const r = origReplace(...args); onNav(); return r; };
    window.addEventListener("popstate", onNav);
    return () => {
      clearTimeout(timer);
      hist.pushState = origPush; // restore the originals — never leave wrappers behind
      hist.replaceState = origReplace;
      window.removeEventListener("popstate", onNav);
    };
  }, []);

  if (!visible) return null;
  return (
    <div role="status" aria-live="polite"
      className="fixed left-1/2 top-4 z-[100] -translate-x-1/2 rounded-xl border border-volt/50 bg-panel px-4 py-2 text-sm font-semibold text-white shadow-xl">
      <span aria-hidden className="mr-1.5 text-volt">✓</span>{label}
    </div>
  );
}