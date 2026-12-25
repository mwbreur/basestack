"use client";

import { useState } from "react";
import { subscribeAction } from "@/app/(public)/nieuwsbrief/actions";

/** Footer newsletter signup. Client component so it can show an inline success state. */
export function NewsletterForm() {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (done) return <p className="text-sm text-volt">Bedankt! Je staat op de hoogte. ✓</p>;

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
      <input required type="email" name="email" placeholder="jij@email.nl" inputMode="email"
        className="min-w-0 flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-white placeholder:text-body/50 focus:border-volt outline-none" />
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
