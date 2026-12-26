"use client";

/** Quick-find field for /admin/settings (owner request 2026-12-26: "search field to find
 *  settings quickly"). Filters the foldable sections (`details[data-settings-card]`) by any
 *  text they contain — title, hint or form labels — and auto-opens the matches. Clearing the
 *  query restores every section; open/closed state stays owned by PersistDisclosure otherwise.
 *  Presentation only: no data leaves the browser, no server action involved. */

import { useState } from "react";
import { inputCls } from "@/lib/ui"; // canonical input styling — never a local literal (design-tokens regression)

/** case- and diacritic-insensitive compare so "kleuren" also matches " Kleur* " variants. */
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function SettingsSearch() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<number | null>(null); // null = no query yet → show nothing

  const apply = (value: string) => {
    setQuery(value);
    const q = norm(value.trim());
    const cards = Array.from(document.querySelectorAll<HTMLElement>("details[data-settings-card]"));
    if (!cards.length) return;
    let n = 0;
    for (const card of cards) {
      const match = !q || norm(card.textContent ?? "").includes(q);
      card.style.display = match ? "" : "none";
      if (match) {
        n += 1;
        if (q) (card as HTMLDetailsElement).open = true; // jump straight into the answer
      }
    }
    setHits(q ? n : null);
  };

  return (
    <div className="flex items-center gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => apply(e.target.value)}
        placeholder="Zoek instellingen — bijv. valuta, kleuren, logo…"
        aria-label="Zoek instellingen"
        className={`${inputCls} w-full max-w-md`}
      />
      {hits !== null && (
        <span className={`text-xs whitespace-nowrap ${hits === 0 ? "text-red-300" : "text-body/70"}`}>
          {hits === 0 ? "geen resultaten" : `${hits} ${hits === 1 ? "sectie" : "secties"}`}
        </span>
      )}
    </div>
  );
}