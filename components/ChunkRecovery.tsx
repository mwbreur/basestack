"use client";

import { useEffect } from "react";

const STALE_KEY = "basestack:chunk-reload";

function isStaleChunkError(target: EventTarget | null, message: string): boolean {
  if (target instanceof HTMLScriptElement && /_next\/static\/chunks\//.test(target.src)) return true;
  return /ChunkLoadError|Loading chunk \d+ failed|failed to fetch dynamically imported module/i.test(message);
}

/**
 * Deploys replace the hashed chunk files on disk, but tabs that were open before a deploy
 * keep referencing the old hashes — client-side navigation into a lazy route then fails with
 * ChunkLoadError and Next shows its "Application error" overlay until a manual refresh.
 *
 * webpack loads chunks by injecting <script> tags, so those failures surface as capture-phase
 * resource error events (resource errors do not bubble, hence `true`). Dynamic-import failures
 * additionally arrive as unhandled promise rejections. On either signal we reload exactly once:
 * a sessionStorage cooldown makes sure a genuinely missing chunk cannot cause an infinite
 * reload loop — after the cooldown expires the error is allowed to surface normally.
 */
export default function ChunkRecovery(): null {
  useEffect(() => {
    const recover = (source: string) => {
      let last = 0;
      try {
        last = Number(sessionStorage.getItem(STALE_KEY) ?? 0);
      } catch {
        /* storage unavailable (private mode etc.): reload anyway, just once per load */
      }
      const now = Date.now();
      if (now - last < 10_000) return; // a reload happened moments ago — let the error show
      try {
        sessionStorage.setItem(STALE_KEY, String(now));
      } catch {
        /* ignore */
      }
      window.location.reload();
    };

    const onError = (e: ErrorEvent) => {
      if (isStaleChunkError(e.target, typeof e.message === "string" ? e.message : "")) {
        recover("script-error");
      }
    };

    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      const text = `${typeof r?.name === "string" ? r.name : ""} ${typeof r?.message === "string" ? r.message : ""}`;
      if (/ChunkLoadError|Loading chunk \d+ failed|failed to fetch dynamically imported module/i.test(text)) {
        recover("rejection");
      }
    };

    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
