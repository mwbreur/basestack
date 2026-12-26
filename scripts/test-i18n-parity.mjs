// Issue #62: dictionary-key parity + translation-quality guard for lib/public-i18n.ts.
// Static-only (no server/DB), same style as test-design-tokens.mjs. Fails when:
//   1. a key exists in one locale dictionary but not the other (silent fallback risk), or
//   2. an NL value is byte-identical to its EN value AND looks translatable
//      (contains letters beyond placeholder/brand tokens) — the #62 gap class:
//      English left inside the Dutch dictionary.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = fs.readFileSync(path.join(root, "lib", "public-i18n.ts"), "utf8");

function dictSection(name) {
  const start = src.indexOf(`const ${name}: Dict = {`);
  assert.ok(start >= 0, `${name} dictionary found`);
  // take until the matching closing "};\n" at column 0 (dictionaries are top-level consts)
  const end = src.indexOf("\n};", start);
  assert.ok(end > start, `${name} dictionary terminates`);
  return src.slice(start, end);
}

function entries(section) {
  const out = {};
  const re = /^\s*"((?:[^"\\]|\\.)+)":\s*"((?:[^"\\]|\\.)*)",?\s*$/gm;
  let m;
  while ((m = re.exec(section)) !== null) out[m[1]] = m[2];
  return out;
}

const nl = entries(dictSection("NL"));
const en = entries(dictSection("EN"));
assert.ok(Object.keys(nl).length > 50 && Object.keys(en).length > 50, "both dictionaries parsed with substantial content");

// 1. key parity (both directions)
const onlyNl = Object.keys(nl).filter((k) => !(k in en));
const onlyEn = Object.keys(en).filter((k) => !(k in nl));
assert.deepEqual(onlyNl, [], `keys missing from EN dictionary: ${onlyNl.slice(0, 5).join(", ")}`);
assert.deepEqual(onlyEn, [], `keys missing from NL dictionary: ${onlyEn.slice(0, 5).join(", ")}`);

// 2. untranslated-value guard: an NL value that is byte-identical to its EN
// value AND is a multi-word phrase (>1 token) is almost certainly left
// untranslated — single words (Home, Contact, WhatsApp…) legitimately match.
// Explicit exemptions: values that are intentionally identical in both locales
// ("home" and "Contact &" are valid Dutch as-is; the rest would be forced Dutch).
const EXEMPT = new Set([
  "nav.ariaHome", "contact.titlePre", "detail.contactOwner",
  // valid Dutch loanwords from the i18n audit — identical in nl and en on purpose:
  "privacy.s4.title",     // "4. Cookies" — Cookies is the Dutch term
  "onderhoud.waLink",     // "WhatsApp {site} →" — product name + arrow
  "appt.serviceLabel",    // "Service *" — 'service' is used in Dutch too
  "inkoop.form.postcode", // "Postcode *" — official Dutch term
]); // valid Dutch/loanwords, identical in both locales
let suspect = 0;
for (const [k, v] of Object.entries(nl)) {
  if (!EXEMPT.has(k) && en[k] === v && v.trim().split(/\s+/).length >= 2 && /[a-z]{2,}/i.test(v)) {
    console.warn(`i18n-parity: suspect untranslated: ${k} = "${v.slice(0, 60)}"`);
    suspect++;
  }
}
assert.ok(suspect === 0, `${suspect} multi-word NL values equal their EN key (untranslated?). Translate them or add an explicit exemption below.`);

console.log(`i18n-parity: OK — ${Object.keys(nl).length} keys per dictionary, parity + untranslated-guard pass`);
