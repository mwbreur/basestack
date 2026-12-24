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
  "app/admin/(app)/bikes/new/page.tsx",
  "app/admin/(app)/bikes/[id]/edit/page.tsx",
  "components/BikeCategoryFields.tsx",
];
for (const rel of migrated) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  assert.match(src, /from "@\/lib\/ui"/, `${rel} imports the design system`);
  assert.doesNotMatch(src, /const (inputCls|cardCls|labelCls)\s*=/, `${rel} has no local primitive constants`);
}
ok(`all ${migrated.length} previously-duplicated files import from @/lib/ui`);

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
assert.ok(ratio("#ffffff", volt) >= 4.0, `white on volt buttons ≥ 4.0 (got ${ratio("#ffffff", volt).toFixed(2)})`);
assert.ok(ratio(volt, ink) >= 3.0, `volt accent on ink ≥ 3.0 (got ${ratio(volt, ink).toFixed(2)})`);
assert.ok(ratio(body, panel) >= 4.5, `body text on panel ≥ 4.5 (got ${ratio(body, panel).toFixed(2)})`);
ok("WCAG contrast: body-on-ink, white-on-volt, volt-on-ink, body-on-panel all pass");

console.log(`design-tokens: ${checks}/4 check groups passed`);