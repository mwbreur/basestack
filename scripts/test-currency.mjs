// Issue #23 slice 1: currency is runtime-configurable (settings key "currency_code",
// managed at /admin/settings). Static-only checks — no server or DB needed, fast and stable.
//
// Enforced invariants:
//   1. lib/format.ts resolves the currency per call from settings — no module-load snapshot
//      (that would freeze the shipped default and ignore owner changes until restart).
//   2. The four admin pages that used to declare their own euro() formatter now import the
//      shared helper and contain no Intl.NumberFormat of their own.
//   3. Tree-wide drift guard: nothing under app/ or components/ hard-codes a currency code;
//      only lib/format.ts may mention "EUR" (its documented fallback default).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// ── 1. lib/format.ts is settings-driven, never snapshotted at module load ─────────
const fmt = fs.readFileSync(path.join(root, "lib", "format.ts"), "utf8");
assert.match(fmt, /import \{ getSetting \} from "\.\/db"/, "format.ts reads settings");
assert.match(fmt, /currency_code/, "format.ts reads the currency setting key");
assert.doesNotMatch(fmt, /^const \w+ = new Intl\.NumberFormat/m, "no module-load formatter snapshot (changes must apply live)");
ok("lib/format.ts resolves the currency per call from settings");

// ── 2. migrated pages use the shared formatters ───────────────────────────────────
const migrated = [
  "app/admin/(app)/service/page.tsx",
  "app/admin/(app)/service/[id]/page.tsx",
  "app/admin/(app)/packages/page.tsx",
  "app/admin/(print)/service/[id]/factuur/page.tsx",
];
for (const rel of migrated) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  assert.match(src, /import \{ fmtAmount \} from "@\/lib\/format"/, `${rel} imports the shared formatter`);
  assert.doesNotMatch(src, /Intl\.NumberFormat/, `${rel} declares no local currency formatter`);
  ok(`${rel} uses the shared formatter`);
}

// ── 3. tree-wide drift guard: no hard-coded currency codes outside lib/format.ts ──
// (settings/page.tsx is exempt: it is the configurator — its preset list legitimately
//  enumerates selectable currencies and it reads the effective value via currencyCode().)
const offenders = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !p.includes(".next") && !p.endsWith(path.join("settings", "page.tsx"))) {
      if (/"EUR"/.test(fs.readFileSync(p, "utf8"))) offenders.push(path.relative(root, p));
    }
  }
};
walk(path.join(root, "app"));
walk(path.join(root, "components"));
assert.deepEqual(offenders, [], `no hard-coded "EUR" outside lib/format.ts (found: ${offenders.join(", ")})`);
ok("no hard-coded currency codes under app/ or components/");

console.log(`test-currency: ${checks} groups passed`);