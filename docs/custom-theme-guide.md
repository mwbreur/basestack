# Custom Theme Guide — rules & workflow for generating a theme

Whoever generates a theme here — an AI or a human — follows this guide so the result
works in one go. It complements [design-system.md](./design-system.md) (which states the
invariants); this document is the *workflow*: what a theme must take into account, where
it plugs in, and which gates prove it works.

## 0. Where a theme lives (three layers)

| Layer | File(s) | Who changes it | Effect |
|---|---|---|---|
| **1. Design tokens** | `app/globals.css` → `@theme { … }` | developer (rebuild) | Defaults every Tailwind utility (`bg-volt`, `border-edge`, `text-body`, …) resolves from |
| **2. Owner overrides** | Admin ▸ Settings ▸ *Websitekleuren* → `saveColorsAction` in `app/admin/(app)/settings/actions.ts`, replayed by `app/layout.tsx` as inline `--color-*` vars on `<body>` | site owner (no rebuild) | Live-restyles tokens 1–4 (`volt`, `ink`, `panel`, `edge`) for everyone |
| **3. Visitor presets** | `lib/theme-presets.ts` + `components/ThemePresets.tsx`, replayed pre-hydration by the boot script in `app/layout.tsx` | each visitor (localStorage) | Accent-only override (`--color-volt`, `--color-volt-dim`) per browser |

A **generated theme** is one of: a new entry in layer 3 (accent preset), a token-set for
layer 1 (full palette change), or values fed through layer 2. Pick the layer before you
start — they have different contracts below.

## 1. The token contract (what every theme must define)

All eight colour tokens live in `app/globals.css` under `@theme`. A theme that touches any
of them must state a value for each and respect the roles:

| Token | Role | Rule |
|---|---|---|
| `--color-ink` | page background | darkest surface; body text sits on it |
| `--color-panel` | inputs, raised surfaces | must stay distinct from ink *and* edge |
| `--color-card` | card surfaces (alias of panel by default) | keep equal to panel unless deliberately diverging |
| `--color-edge` | 1px borders, dividers, scrollbars | subtle — not a content colour |
| `--color-volt` | primary accent: links, focus ring, selection, glow | ≥ 3.0 contrast on ink |
| `--color-volt-dim` | hover state of volt | darker/stronger variant of volt |
| `--color-volt-action` | **button backgrounds** (issue #70) | white text needs ≥ 4.5 here — primary buttons never use plain `volt` |
| `--color-body` | secondary text | ≥ 4.5 on both ink and panel |

**Contrast invariants (enforced by `scripts/test-design-tokens.mjs`):**
body-on-ink ≥ 4.5 · white-on-volt ≥ 4.0 · volt-on-ink ≥ 3.0 · body-on-panel ≥ 4.5.
A generated palette must show its computed ratios for all four pairs *before* shipping;
if any is red, adjust the palette — don't ship and hope.

The app is dark-only (`html { color-scheme: dark; }`). A theme that swaps to a light base
must change `color-scheme`, `body` colour and every token role deliberately — that's a
design-system change, not a preset.

## 2. Buttons

- Use the `Button` component (`components/ui.tsx`) with variants `primary | secondary | danger | ghost`. Primary is `bg-volt-action … glow-volt`; min touch target `min-h-11`; disabled state handled.
- Raw classes only via `btnCls` / `fileBtnCls` from `lib/ui.ts` (legacy paths). Never hand-roll a new button style — that's exactly the drift the design-tokens guard exists to stop.
- The CTA glow `.glow-volt` derives its colour from `var(--color-volt)` via `color-mix` (with an rgba fallback for old browsers), so **a custom accent automatically gets its own glow** — never hardcode a glow colour in a component.

## 3. Fields (inputs, selects, textareas)

- `inputCls` and `labelCls` come from `@/lib/ui` — importing them is mandatory; re-declaring the same constants locally fails the tree-wide drift guard (`scripts/test-design-tokens.mjs`). If you need *layout-only* local style vars (grid wrappers etc.), give them a different name (the established escape hatch: `fieldBox`).
- Focus visibility is global: `:focus-visible` outline uses `--color-volt`, so inputs, buttons and links all gain the theme's accent ring automatically. Never remove or override outlines.
- Selects/textareas/file inputs share the `inputCls` shape; state colours (ok/warn/danger) belong to `Alert`/`Badge` tones, not to field styling.

## 4. Layout

- Cards: `cardCls` (`rounded-2xl border border-edge bg-card p-4 space-y-3`) or the `Card` section component in admin — surfaces follow token overrides for free.
- Admin pages compose `PageHeader`, collapsible `Card`s and the nav groups; tables that have a header row must share one grid constant between header and rows so columns never drift (the parts-catalog lesson).
- Public pages may keep their own presentation layout but consume the same tokens — they must not hardcode brand colours either (design-system rule 1).

## 5. Effects & motion

- Existing effects: `.glow-volt` (CTA glow), `.animate-rise` (entrance), marquee (for-sale strip), `::selection`, scrollbars. Every animation honours `prefers-reduced-motion` — **a generated theme's new effect must ship with the same media query** or it fails review.
- Effects may reference tokens (`var(--color-volt)`, `color-mix`) but never a fixed brand hex, so owner overrides and visitor presets restyle them too.

## 6. Persistence rules (the no-flash contract)

- **Visitor preset:** stored in localStorage under `THEME_PRESET_KEY` (`basestack.theme-preset`), replayed by the synchronous boot script in `app/layout.tsx` *before* hydration, applied on `documentElement` as `--color-volt`/`--color-volt-dim`. Choosing "Standaard" removes both properties. State settles in a mount effect only — never during SSR (private-mode safe).
- **Owner overrides:** server-rendered inline styles on `<body>` — no flash by construction; invalid/empty values clear the setting and fall back to the shipped theme (`saveColorsAction` validates `^#[0-9a-f]{6}$`).
- **Variable names matter.** Overrides must use the token names (`--color-volt`, not `--volt`) — short names were read by nothing and made the Settings pickers a visual no-op (fixed 2026-12-26). Any new theme layer must be checked against what actually consumes the variable.

## 7. Workflow (ordered)

1. **Brief.** Name/mood, accent hex, background + surface + border hexes, optional effect personality. Accent-only request → layer 3; full palette → layer 1 (+ optionally layer 2 defaults).
2. **Token table.** Produce every token's hex and compute the four contrast ratios plus the white-on-`volt-action` ≥ 4.5 button rule. Red anywhere → revise.
3. **Apply at the right layer.**
   - Preset: add `{ id: { label, volt, voltDim } }` to `THEME_PRESETS` in `lib/theme-presets.ts` (id lowercase ASCII; `default` is reserved and means "clear overrides"). The picker UI and boot script pick new entries up automatically.
   - Full palette: edit the `@theme` block in `app/globals.css`; update `.glow-volt`'s rgba *fallback* line to match the new accent (the `color-mix` line follows automatically).
4. **Gates.** `node scripts/test-design-tokens.mjs` (contrast + drift) → `npm run build` → regression suite (`scripts/test-*.mjs`, incl. `test-form-throttle` against a live server started with `BASESTACK_TRUSTED_PROXY=127.0.0.1 PORT=3001`).
5. **Visual pass.** Admin and public pages, desktop + mobile widths: focus rings, button glow in the new accent, card/edge separation, marquee and entrance animations, reduced-motion emulation. A stored preset must survive reload with no flash of the default palette.
6. **Commit** referencing the issue; no brand hex outside `globals.css` / `lib/theme-presets.ts`.

## 8. AI prompt template

Paste this (filled in) to an AI that should generate a theme:

> Generate a custom theme for BaseStack following `docs/custom-theme-guide.md`.
> Mood: «…» · Accent: #… · Background: #… · Surface: #… · Border: #… · Effect: «…».
> Output: (1) the full token table incl. `--color-volt-dim`, `--color-volt-action`, `--color-body`/`--color-card` derivations; (2) computed contrast ratios for body-on-ink ≥ 4.5, white-on-volt ≥ 4.0, volt-on-ink ≥ 3.0, body-on-panel ≥ 4.5, white-on-volt-action ≥ 4.5 — fix the palette if any fails; (3) the exact edit (preset entry or `@theme` block) using token variable names `--color-*`; (4) any new effect with a `prefers-reduced-motion` fallback; (5) the gate commands to run. Do not hardcode hexes outside tokens/presets and do not re-declare `inputCls`/`cardCls`/`labelCls`.