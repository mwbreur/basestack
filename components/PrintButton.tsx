"use client";

/** Small client button for window.print() — used on the printable factuur route. */
export function PrintButton({ label = "Printen" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()}
      className="px-4 py-2 rounded-lg bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors">
      {label}
    </button>
  );
}
