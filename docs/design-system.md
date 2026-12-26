# BaseStack design system (issue #24 §1)

Single source of truth for admin/public UI styling. Enforced by
`scripts/test-design-tokens.mjs` (6 check groups, runs in the regression suite).

## Colour tokens (app/globals.css `@theme`)

| Token | Value | Use |
|---|---|---|
| `--color-ink` | #0b0b0d | page background |
| `--color-panel` | #16161a | cards, inputs, raised surfaces |
| `--color-card` | #16161a | alias consumed by `cardCls` (landed 2026-12-24; previously dead) |
| `--color-edge` | #27272e | 1px borders |
| `--color-volt` | #8b5cf6 | primary accent (buttons, focus, links) |
| `--color-volt-dim` | #6d4bd0 | hover state for volt |
| `--color-body` | #a1a1aa | secondary text |

Contrast invariants (guard-enforced): body-on-ink ≥ 4.5, white-on-volt ≥ 4.0,
volt-on-ink ≥ 3.0, body-on-panel ≥ 4.5. Any token change must keep these green.

## String primitives (lib/ui.ts)

`inputCls`, `labelCls`, `cardCls` — import from `@/lib/ui`; never re-declare
locally (tree-wide drift guard). Migration of legacy inline literals is
tracked by the guard's PENDING list: migrating a file means removing it from
that list in the same change (the guard fails otherwise, so progress is
monotonic and enforced).

## Component primitives (components/ui.tsx)

All are `"use client"`; import from `@/components/ui`.

- `Button({variant?: "primary"|"secondary"|"danger"|"ghost", ...buttonProps})` —
  min-h-11 touch target, glow on primary, disabled opacity handled.
- `Badge({tone?: "neutral"|"info"|"ok"|"warn"|"danger"})` — status pill; replaces
  the three former divergent badge implementations.
- `EmptyState({title, hint?, action?})` — dashed-border empty panel.
- `Alert({tone?: "info"|"warn"|"error"})` — inline banner; role=alert on error.
- `PageHeader({title, context?, action?})` — consistent page title row.
- `Dialog({open, onClose, title, children})` — modal with Escape/backdrop close,
  aria-modal, labelled by title. Replacement path for native window.confirm().

## Rules

1. Never hardcode brand colours — use the token utilities (`bg-panel`, `border-edge`, …).
2. Radii/spacing/type follow Tailwind defaults as used by the primitives
   (rounded-xl controls, rounded-2xl cards, 4px spacing grid); don't invent one-offs.
3. Focus visibility: global `:focus-visible` outline in volt (globals.css) — don't remove outlines.
4. Reduced motion: `.animate-rise` and marquee auto-disable via prefers-reduced-motion.
5. Public pages may compose the same tokens but keep their own presentation layout;
   admin primitives are for `app/admin/**` and shared form components.

## Roadmap (deferred, documented)

- Curated accent presets replacing the 4 raw hex pickers (component exists:
  components/ThemePresets.tsx — wiring into the settings card is a follow-up).
- Light/dark/system mode: tokens are centralized so a `data-theme` override layer
  is a globals.css-only change when brand direction lands.
- Table density preference (compact/comfortable) per user.

## MotoSchurink Showroom theme

The owner can publish **MotoSchurink — Showroom** or switch back to **Classic**
at `/admin/settings` → Storefront theme. The default is Classic; the setting is
read on each public request, with no schema migration or deployment required to
switch after this release. The admin interface is not restyled.

The Showroom preset follows the supplied black/purple design concept with
a cinematic background, italic Chakra Petch headings, a compact wordmark,
a three-card grid using only public non-sold bikes, real inventory photos and prices,
and a sell CTA. Custom hero text/links, uploaded logo and banner take priority;
the default hero photo is illustrative, not a stock listing. The built-in
contrast scrim always remains on the Showroom hero. Other owner-managed home
content and existing storefront routes remain intact. The original theme and
visitor accent picker remain available; the Showroom palette is deliberately
scoped to the public wrapper.

The theme picker in Settings ▸ Websitekleuren additionally offers a **Showroom** full-palette preview
(`showroom` in `lib/theme-presets.ts`): replayed pre-hydration by PRESET_BOOT, it swaps the same surface and
text tokens site-wide while the storefront layout stays classic — the owner-controlled theme switch remains
the only route to the Showroom layout. "Standaard" clears every preset variable (`PRESET_VARS`), so no
override lingers after switching back. Preset vars are set with important-grade inline priority so a stored
visitor preset always wins over the owner's body-level override vars; "Standaard" removes them and the owner
palette (or stylesheet defaults) shows through again.
