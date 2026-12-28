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
 * The `--color-card` token landed 2026-12-24 (issue #24 §1): bg-card now
 * resolves to the anthracite surface, so cardCls renders as documented.
 */

/** Standard text input / textarea base for admin forms. */
export const inputCls =
  "w-full rounded-xl bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none";

/** Small uppercase-ish field label used above admin form controls. */
export const labelCls = "text-xs text-body";

/** Bordered anthracite section card. */
/** Canonical bordered anthracite section card — the literal below is pinned by
 *  scripts/test-design-tokens.mjs; keep it as one string. */
export const cardCls = "rounded-2xl border border-edge bg-card p-4 space-y-3";
/** Card surface WITHOUT flow spacing — compose with grid/flex where `gap` owns
 *  the rhythm (space-y-3 inside a grid re-adds margin-bottom to every cell and
 *  breaks items-end baseline alignment; see /admin/users create-form, 2026-12-26). */
export const cardBoxCls = "rounded-2xl border border-edge bg-card p-4";

/** Primary action button class string — the single source for links styled as
 *  buttons (the Button component in components/ui.tsx covers real <button>s;
 *  this export prevents per-page re-declaration of the same pill styling). */
export const btnCls = "px-6 py-3 rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors";

/** File-upload input styling (label-wrapped <input type="file">), single source. */
export const fileBtnCls = "text-sm text-body file:mr-3 file:rounded-lg file:border-0 file:bg-volt/15 file:px-3 file:py-2 file:text-volt hover:file:bg-volt/25";
export const dialogInputCls = "w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none";
export const dialogCls = "m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-edge bg-panel p-5 text-white shadow-xl backdrop:bg-black/70";
