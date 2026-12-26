/**
 * The little "?" that explains a complicated field (owner request 2026-12-26).
 *
 * Pure CSS/HTML — no JS, no client bundle: hover OR keyboard focus shows the bubble.
 * `text` is always a translated string (pass t(lang, "help.xyz")), so the hint follows
 * the admin language setting like every other label. Rendered inside <label> contexts,
 * it must not submit forms: type="button", tabIndex 0 for keyboard access, aria-label
 * carries the same text for screen readers.
 */
export function HelpHint({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex align-middle ml-1">
      <button
        type="button"
        tabIndex={0}
        aria-label={text}
        className="h-4 w-4 rounded-full border border-edge text-[10px] leading-none text-muted hover:text-white hover:border-volt focus:border-volt focus:outline-none cursor-help select-none"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 bottom-full z-50 mb-1.5 w-56 -translate-x-1/2 rounded-lg border border-edge bg-panel p-2 text-[11px] leading-snug text-muted opacity-0 shadow-xl transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}