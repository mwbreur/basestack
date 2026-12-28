"use client";

/** Fold/unfold-all control for /admin/settings (owner request 2026-12-28: the page needs an
 *  'inklappen/uitklappen alles' button next to the quick-find field).
 *
 *  Toggles `open` on every visible foldable section (`details[data-settings-card]`). The toggle
 *  event fires for programmatic opens too, so PersistDisclosure's capture-phase listener stores
 *  each new state in localStorage — a fold-all survives saves and reloads like any manual toggle.
 *  Sections hidden by an active search filter (display:none) are skipped: the owner folds what
 *  they can see. Presentation only; no data leaves the browser. */

const btnCls =
  "px-3 py-2 rounded-lg border border-edge bg-panel text-white text-xs hover:border-volt/60 transition-colors whitespace-nowrap";

export function SettingsFoldControls({ lang = "nl" }: { lang?: "nl" | "en" }) {
  const setAll = (open: boolean) => {
    document.querySelectorAll<HTMLElement>("details[data-settings-card]").forEach((card) => {
      if (card.style.display === "none") return; // respect the active search filter
      (card as HTMLDetailsElement).open = open;
    });
  };
  const en = lang === "en";
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setAll(true)} className={btnCls} aria-label={en ? "Expand all sections" : "Alle secties uitklappen"}>
        {en ? "▾ Expand all" : "▾ Alles uitklappen"}
      </button>
      <button type="button" onClick={() => setAll(false)} className={btnCls} aria-label={en ? "Collapse all sections" : "Alle secties inklappen"}>
        {en ? "▸ Collapse all" : "▸ Alles inklappen"}
      </button>
    </div>
  );
}