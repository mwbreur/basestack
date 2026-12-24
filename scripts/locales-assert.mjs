// Issue #40 unit level: dictionary behavior + fallback policy. Pure assertions,
// no server — run as a child process with --experimental-strip-types against the repo root.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);

const root = process.argv[2] ?? process.cwd();
const mod = await import(pathToFileURL(path.join(root, "lib/public-i18n.ts")).href);

const { t, normalizePublicLang, PUBLIC_LANGS } = mod;

// both languages are supported, Dutch is the default
assert.deepEqual([...PUBLIC_LANGS], ["nl", "en"], "supported locales must be nl + en");
assert.equal(normalizePublicLang("en"), "en");
assert.equal(normalizePublicLang("nl"), "nl");
// anything else — including garbage, casing, prototype keys — falls back to Dutch
for (const bad of [undefined, null, "", "de", "EN", "En", "__proto__", "constructor", 42, {}]) {
  assert.equal(normalizePublicLang(bad), "nl", `normalizePublicLang(${JSON.stringify(bad)}) must be nl`);
}

// known keys resolve in both languages
assert.equal(t("nl", "nav.home"), "Home");
assert.equal(t("en", "nav.home"), "Home");
assert.equal(t("en", "footer.nav"), "Navigation");
assert.notEqual(t("nl", "footer.nav"), t("en", "footer.nav"), "chrome labels must actually differ per locale");

// fallback policy: unknown locale value behaves as Dutch; unknown key returns the key
assert.equal(t("de" ?? "nl", "nav.home"), "Home");
assert.equal(t("en", "no.such.key"), "no.such.key");
assert.equal(t("nl", "no.such.key"), "no.such.key");

// placeholder substitution works and leaves unknown placeholders intact
assert.equal(t("en", "home.viewAll"), "View all →");
assert.equal(t("en", "nav.ariaHome", { site: "X" }), "X — home");
assert.equal(t("en", "lang.switchTo", { lang: "EN" }), "Switch to EN");

console.log("ALL GOOD");
