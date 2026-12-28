"use client";

import { useState, useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";
import { t, type PublicLang } from "@/lib/public-i18n";

/**
 * Issue #40: visitor language switcher for the public site. Lives in the sticky
 * header (all viewports) so it is reachable on desktop and mobile navigation.
 * The current page's pathname (without basePath) is sent along so the server can
 * refresh back to exactly this URL — switching languages never navigates away.
 */
export function LangSwitch({ lang, localeApi }: { lang: PublicLang; /** basePath-prefixed URL of the locale API — client fetch() does NOT get Next's basePath applied, so it must be passed in */ localeApi: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  const setLang = (next: PublicLang) => {
    if (next === lang || pending) return;
    startTransition(async () => {
      try {
        await fetch(localeApi, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lang: next, next: pathname }),
        });
      } catch {
        /* offline/failed request: the UI simply stays on the current language */
      }
      router.refresh(); // re-renders the server tree with the new cookie in effect
    });
  };

  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-edge bg-panel/60 p-0.5" role="group" aria-label={t(lang, "lang.label")}>
      {(["nl", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          disabled={pending || l === lang}
          aria-pressed={l === lang}
          className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors ${
            l === lang ? "bg-volt/20 text-volt" : "text-body hover:text-on-ink"
          }`}
        >
          {t(lang, `lang.${l}`)}
        </button>
      ))}
    </div>
  );
}
