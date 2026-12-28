"use client";

import { useState } from "react";
import { subscribeAction } from "@/app/(public)/nieuwsbrief/actions";
import { t, type PublicLang } from "@/lib/public-i18n";

/** Footer newsletter signup. Client component so it can show an inline success state. */
export function NewsletterForm({ lang }: { lang: PublicLang }) {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (done) return <p className="text-sm text-volt">{t(lang, "newsletter.done")}</p>;

  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError("");
        const res = await subscribeAction(new FormData(e.currentTarget));
        setBusy(false);
        if (res?.error) setError(res.error);
        else setDone(true);
      }}>
      <input required type="email" name="email" placeholder={t(lang, "newsletter.placeholder")} inputMode="email"
        className="min-w-0 flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-on-ink placeholder:text-body/50 focus:border-volt outline-none" />
      {/* honeypot (issue #9): filled by bots, never visible to humans */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <button type="submit" disabled={busy}
        className="px-3 py-2 rounded-lg bg-volt/90 hover:bg-volt-action text-white text-sm font-semibold transition-colors disabled:opacity-50">
        {busy ? "…" : "Ok"}
      </button>
      {error && <p className="text-xs text-red-400 mt-1 w-full">{error}</p>}
    </form>
  );
}
