"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { t, type PublicLang } from "@/lib/public-i18n";

const KEY = "ms_cookie_notice_ok";

/** Consent bar for the public site. Persists the choice in localStorage; hides on mobile
 *  above the fixed tab bar (bottom-20) so it never covers navigation. */
export function CookieNotice({ lang }: { lang: PublicLang }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) setShow(true); } catch { /* private mode: just show it */ }
  }, []);

  if (!show) return null;

  return (
    <div className="fixed z-50 inset-x-3 bottom-20 md:inset-x-auto md:right-4 md:bottom-4 md:max-w-sm rounded-xl border border-edge bg-panel/95 backdrop-blur p-4 shadow-2xl animate-rise">
      <p className="text-sm text-body leading-relaxed">
        {t(lang, "cookie.text")}
      </p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Link href="/privacy" className="text-xs text-volt hover:underline">{t(lang, "cookie.privacy")}</Link>
        <button type="button"
          onClick={() => { try { localStorage.setItem(KEY, "1"); } catch {} setShow(false); }}
          className="px-4 py-2 rounded-lg bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors">
          {t(lang, "cookie.accept")}
        </button>
      </div>
    </div>
  );
}
