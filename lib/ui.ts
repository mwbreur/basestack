/**
 * Issue #24 §1 — design-system primitives (single source of truth).
 *
 * Before this module every admin page re-declared its own `inputCls` /
 * `cardCls` / `labelCls` string constants, which had already drifted apart
 * (e.g. the blokken page used a smaller rounded-lg bg-ink input while the
 * rest of the back office uses the rounded-xl bg-panel pattern; the bike
 * edit forms used a roomier px-4 py-3 variant). Importing from here keeps
 * form controls visually consistent and makes future token changes a
 * one-line edit instead of a 7-file sweep.
 *
 * Values are the canonical variants already used by the majority of admin
 * pages — migrating callers here is intentionally visual-change-free except
 * for the documented drift fixes (blokken inputs, bike-form input density).
 *
 * KNOWN GAP: `bg-card` in cardCls does not resolve to a Tailwind utility
 * because no `--color-card` token exists yet (cards currently render
 * transparent inside bordered boxes). Left as-is on purpose: defining the
 * token is a brand decision (surface elevation), and when it lands, every
 * admin page picks it up from this one line.
 */

/** Standard text input / textarea base for admin forms. */
export const inputCls =
  "w-full rounded-xl bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none";

/** Small uppercase-ish field label used above admin form controls. */
export const labelCls = "text-xs text-body";

/** Bordered anthracite section card (see KNOWN GAP note above re: bg-card). */
export const cardCls = "rounded-2xl border border-edge bg-card p-4 space-y-3";