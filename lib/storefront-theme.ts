/** Storefront layout is an owner-published setting, independent of visitor accent presets.
 * Unknown or absent settings must preserve the existing storefront. */
export const STOREFRONT_THEME_KEY = "storefront_theme";
export const STOREFRONT_THEMES = ["classic", "showroom"] as const;
export type StorefrontTheme = typeof STOREFRONT_THEMES[number];

export function resolveStorefrontTheme(value: string | undefined | null): StorefrontTheme {
  return value === "showroom" ? "showroom" : "classic";
}
