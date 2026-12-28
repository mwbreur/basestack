// Issue #24 §1 (design system): invariant checks for the UI primitives module.
// Static-only — no server or DB needed, so this runs fast and never flakes.
//
// Enforced invariants:
//   1. lib/ui.ts is the single source of truth for inputCls/cardCls/labelCls.
//   2. No page or component re-declares those constants locally (drift guard —
//      this is exactly what happened before: 7 divergent copies, one of them
//      drifted to a smaller rounded-lg bg-ink input on the blokken page).
//   3. The seven previously-duplicated files import from "@/lib/ui".
//   4. Brand colors in app/globals.css meet minimum WCAG contrast for the
//      key text/background pairs (body-on-ink, white-on-volt, volt-on-ink).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// ── 1. lib/ui.ts exports the canonical primitives ──────────────────────────
const ui = fs.readFileSync(path.join(root, "lib", "ui.ts"), "utf8");
assert.match(ui, /export const inputCls =\n?\s*"w-full rounded-xl bg-panel border border-edge px-3 py-2 text-white placeholder:text-body\/50 focus:border-volt outline-none"/, "inputCls canonical");
assert.match(ui, /export const labelCls = "text-xs text-body"/, "labelCls canonical");
assert.match(ui, /export const cardCls = "rounded-2xl border border-edge bg-card p-4 space-y-3"/, "cardCls canonical");
ok("lib/ui.ts exports the three canonical primitives");

// ── 2/3. No local re-declarations; migrated files import from @/lib/ui ─────
const migrated = [
  "app/admin/(app)/blokken/page.tsx",
  "app/admin/(app)/users/page.tsx",
  "app/admin/(app)/packages/page.tsx",
  "app/admin/(app)/categories/page.tsx",
  "app/admin/(app)/bikes/BikeEditor.tsx",
  "components/BikeCategoryFields.tsx",
];
for (const rel of migrated) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  assert.match(src, /from "@\/lib\/ui"/, `${rel} imports the design system`);
  assert.doesNotMatch(src, /const (inputCls|cardCls|labelCls)\s*=/, `${rel} has no local primitive constants`);
}
ok(`all ${migrated.length} previously-duplicated files import from @/lib/ui`);

// Keep both bike routes on the same form instead of duplicating field markup.
for (const route of ["new", "[id]/edit"]) {
  const page = fs.readFileSync(path.join(root, "app/admin/(app)/bikes", route, "page.tsx"), "utf8");
  assert.match(page, /<BikeEditor\b/);
  assert.doesNotMatch(page, /<(?:input|select|textarea|ActionForm|form)\b/);
}

// Drift guard across the whole tree: only lib/ui.ts may define these names.
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/node_modules|\.next|\.git/.test(e.name)) walk(p, out); }
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}
const offenders = [];
for (const f of walk(path.join(root, "app")).concat(walk(path.join(root, "components")))) {
  const src = fs.readFileSync(f, "utf8");
  if (/const (inputCls|cardCls|labelCls)\s*=/.test(src)) offenders.push(path.relative(root, f));
}
assert.deepEqual(offenders, [], "no page/component re-declares primitive constants");
ok("drift guard: no other file defines inputCls/cardCls/labelCls");

// ── 4. WCAG contrast of the brand palette ──────────────────────────────────
const css = fs.readFileSync(path.join(root, "app", "globals.css"), "utf8");
function token(name) {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i"));
  assert.ok(m, `token --color-${name} exists`);
  return m[1];
}
function lum(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const ink = token("ink"), panel = token("panel"), volt = token("volt"), body = token("body");
assert.ok(ratio(body, ink) >= 4.5, `body text on ink ≥ 4.5 (got ${ratio(body, ink).toFixed(2)})`);
// Issue #70: normal-size text needs the full WCAG AA ratio (4.5), and solid
// action buttons must use the dedicated --color-volt-action token, not the
// accent — a palette that only reaches 4.0 here fails this check by design.
const voltAction = token("volt-action");
assert.ok(ratio("#ffffff", voltAction) >= 4.5, `white on volt-action buttons ≥ 4.5 (got ${ratio("#ffffff", voltAction).toFixed(2)})`);
assert.ok(ratio("#ffffff", volt) < 4.5, `volt accent itself stays below the AA text bar (accent-only role)`);
assert.ok(ratio(volt, ink) >= 3.0, `volt accent on ink ≥ 3.0 (got ${ratio(volt, ink).toFixed(2)})`);
assert.ok(ratio(body, panel) >= 4.5, `body text on panel ≥ 4.5 (got ${ratio(body, panel).toFixed(2)})`);
ok("WCAG contrast: body-on-ink, white-on-volt-action, volt-on-ink, body-on-panel all pass");

// ── 4b. Solid-button drift guard (issue #70): no page/component may go back to
// a solid bg-volt button — the AA-safe action token is the only path. Legacy
// translucent variants (bg-volt/15 badges etc.) are unaffected by this rule.
const btnDrift = [];
for (const f of walk(path.join(root, "app")).concat(walk(path.join(root, "components")))) {
  const src = fs.readFileSync(f, "utf8");
  if (/bg-volt(?![-/a-z])/.test(src.replace(/bg-volt-action/g, ""))) btnDrift.push(path.relative(root, f));
}
assert.deepEqual(btnDrift, [], "no solid bg-volt buttons remain (use bg-volt-action)");
ok("solid-button drift guard: every solid button uses bg-volt-action");

// ── 5. Component primitives exist and are the single source (issue #24 §1) ──
const uiComp = fs.readFileSync(path.join(root, "components", "ui.tsx"), "utf8");
for (const name of ["Button", "Badge", "Dialog", "EmptyState", "Alert", "PageHeader"]) {
  assert.match(uiComp, new RegExp(`export function ${name}\\b`), `components/ui.tsx exports ${name}`);
}
ok("components/ui.tsx exports all six primitives");

// ── 6. Inline-literal drift scan with a self-enforcing PENDING list ─────────
// Files below may still hold pre-migration inline class literals; each one
// MUST be removed from this list in the same change that migrates it (the
// assertion below fails if a pending file no longer contains an escape, or
// if a non-pending file grows one). This makes migration progress monotonic.
// §1 migration (2026-12-24) covered the 7 admin pages that re-declared drifted
// copies of the primitives. The files below still hold pre-migration inline
// literals (some intentional visual variants, e.g. translucent bg-panel/60 on
// the login card). Each entry re-allows exactly one legacy escape; the scan
// fails if a pending file stops containing one, so the list can only shrink —
// progress is enforced, not optional. Remove a file from this list in the same
// change that migrates it to @/lib/ui / @/components/ui imports.
// Issue #69: migration complete — the list is empty and stays empty. A new
// entry re-allows exactly one legacy escape; removing a file from this list
// is mandatory in the same change that migrates it (monotonic shrink).
const PENDING = [];
const ESCAPE = /w-full rounded-xl bg-panel|rounded-2xl border border-edge|const (input|label|btn|field|fileBtn)\s*=\s*["`]/;
for (const rel of PENDING) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  assert.match(src, ESCAPE, `${rel} is still pending migration — remove it from the PENDING list once migrated`);
}
const literals = [];
for (const f of walk(path.join(root, "app")).concat(walk(path.join(root, "components")))) {
  const rel = path.relative(root, f);
  if (rel === "components\\ui.tsx" || rel === "components/ui.tsx") continue; // the primitives module itself
  if (PENDING.includes(rel)) continue;
  const src = fs.readFileSync(f, "utf8");
  if (ESCAPE.test(src)) literals.push(rel);
}
assert.deepEqual(literals, [], "no file outside the primitives module or PENDING list holds inline class literals");
ok(`inline-literal drift scan clean (${PENDING.length} files pending migration)`);

console.log(`design-tokens: ${checks}/6 check groups passed`);