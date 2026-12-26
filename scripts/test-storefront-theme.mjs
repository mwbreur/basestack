import assert from "node:assert/strict";
import { STOREFRONT_THEME_KEY, STOREFRONT_THEMES, resolveStorefrontTheme } from "../lib/storefront-theme.ts";
assert.equal(STOREFRONT_THEME_KEY, "storefront_theme");
assert.deepEqual(STOREFRONT_THEMES, ["classic", "showroom"]);
assert.equal(resolveStorefrontTheme("showroom"), "showroom");
for (const value of [undefined, null, "", "classic", "unknown", "<script>"]) {
  assert.equal(resolveStorefrontTheme(value), "classic");
}
console.log("storefront theme: opt-in and invalid-setting fallback passed");
