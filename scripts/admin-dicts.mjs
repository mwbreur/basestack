// Shared loader for regression scripts: parses the LIVE admin dictionaries straight out of
// lib/admin-i18n.ts (same text-parsing approach test-i18n-parity.mjs uses for lib/public-i18n.ts).
// Regression scripts must never read merge-staging files from /tmp — those only exist on the
// machine that prepared the merge, and every other machine (CI included) dies with ENOENT.
import { readFileSync } from "node:fs";
import path from "node:path";

function dictSection(src, name) {
  const start = src.indexOf(`const ${name}: Dict = {`);
  if (start < 0) throw new Error(`lib/admin-i18n.ts: "${name}" dictionary not found`);
  const end = src.indexOf("\n};", start);
  if (end < 0) throw new Error(`lib/admin-i18n.ts: "${name}" dictionary never terminates`);
  return src.slice(start, end);
}

function entries(section) {
  const out = {};
  const re = /^\s*"((?:[^"\\]|\\.)+)":\s*"((?:[^"\\]|\\.)*)",?\s*$/gm;
  let m;
  while ((m = re.exec(section)) !== null) out[m[1]] = m[2];
  return out;
}

/** { nl: {key: value}, en: {key: value} } parsed from the live dictionaries. */
export function loadAdminDicts(root = process.cwd()) {
  const src = readFileSync(path.join(root, "lib", "admin-i18n.ts"), "utf8");
  const nl = entries(dictSection(src, "NL"));
  const en = entries(dictSection(src, "EN"));
  if (Object.keys(nl).length < 50 || Object.keys(en).length < 50) {
    throw new Error(
      `admin dictionaries parsed suspiciously small: nl=${Object.keys(nl).length}, en=${Object.keys(en).length}` +
        " — lib/admin-i18n.ts formatting may have changed; update scripts/admin-dicts.mjs",
    );
  }
  return { nl, en };
}
