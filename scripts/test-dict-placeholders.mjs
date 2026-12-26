#!/usr/bin/env node
/**
 * Regression seed — dictionary-placeholder lint.
 *
 * Incident (2026-12-26): /admin/templates rendered the literal string
 * "{n} diensten + checklist" because lib/admin-i18n.ts `templates.createTitle`
 * carries a {n} token that its call site never interpolates — leftover from the
 * i18n wave-3 migration (9ce71fc). Restored wording: "Nieuw template" / "New template".
 *
 * Rule enforced here: every {token} inside a dictionary value must be consumed at
 * each of its t() call sites — via the params object  t(lang, key, { token })  or a
 * chained .replace("{token}", …). A placeholder rendered raw fails this check.
 * Pure source scan; no server interaction (BASE unused).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// 1) Collect dictionary entries straight from the live dictionaries (text-parsing,
//    same approach as scripts/admin-dicts.mjs and test-i18n-parity.mjs — never /tmp staging files).
const entryRe = /^\s*"((?:[^"\\]|\\.)+)":\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$/gm;
const placeholdersByKey = new Map(); // key -> Set(tokens)
for (const f of ["lib/admin-i18n.ts", "lib/public-i18n.ts"]) {
  const src = readFileSync(path.join(ROOT, f), "utf8");
  let m;
  entryRe.lastIndex = 0;
  while ((m = entryRe.exec(src)) !== null) {
    const tokens = [...m[2].matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
    if (tokens.length > 0) placeholdersByKey.set(m[1], new Set(tokens));
  }
}

// 2) Walk every call-site source file under app/ and components/.
function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx?$/.test(name)) yield p;
  }
}

const failures = [];
let checkedKeys = 0;
for (const file of [...walk(path.join(ROOT, "app")), ...walk(path.join(ROOT, "components"))]) {
  const rel = path.relative(ROOT, file);
  const lines = readFileSync(file, "utf8").split("\n");
  for (const [key, tokens] of placeholdersByKey) {
    const quoted = `"${key}"`;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes(quoted)) continue;
      checkedKeys++;
      // Window: the usage line plus the next seven — covers wrapped JSX attribute calls
      // and multi-line params objects (e.g. AppointmentForm appt.summary).
      const windowText = lines.slice(i, i + 8).join(" ");
      for (const token of tokens) {
        const consumed =
          windowText.includes(`.replace("{${token}}"`) ||               // .replace chaining convention (admin t() has no params)
          new RegExp(`\\{[^{}]*\\b${token}\\s*:`).test(windowText) ||   // params object, property form
          new RegExp(`\\{[^{}]*\\b${token}\\b`).test(windowText);       // params object, shorthand — opening brace suffices (close may be past the window)
        if (!consumed) {
          failures.push(`${key} @ ${rel}:${i + 1} — {${token}} is never interpolated at this call site`);
        }
      }
    }
  }
}

// 3) Named pin for the shipped bug: templates.createTitle must carry no placeholder again.
for (const f of ["lib/admin-i18n.ts"]) {
  const src = readFileSync(path.join(ROOT, f), "utf8");
  const m = /"templates\.createTitle":\s*"([^"]*)"/.exec(src);
  if (m && /\{\w+\}/.test(m[1])) {
    failures.push(`templates.createTitle = "${m[1]}" still carries a {placeholder} — must be static wording ("Nieuw template" / "New template")`);
  }
}

if (failures.length > 0) {
  console.error("FAIL dict-placeholder lint:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(`dict-placeholder lint OK — ${placeholdersByKey.size} placeholder-carrying keys, ${checkedKeys} call-site usages checked, all tokens consumed`);