/** Formatting helpers shared by server components.
 *
 * Issue #23 slice 1: the currency is a runtime setting (admin → Website-instellingen,
 * settings key "currency_code"), resolved per call instead of baked in at module load —
 * so an owner change applies immediately without a restart, and unset/malformed values fall
 * back to EUR so fresh installs and legacy databases keep their current appearance. Well-formed
 * but ICU-unknown codes (e.g. "ZZZ") render with the code itself as the symbol — graceful, no crash. */
import { getSetting } from "./db";

const CURRENCY_RE = /^[A-Z]{3}$/;

/** The configured currency code: uppercase ISO-4217, "EUR" when unset or malformed. */
export const currencyCode = (): string => {
  const raw = (getSetting("currency_code") ?? "").toUpperCase().trim();
  return CURRENCY_RE.test(raw) ? raw : "EUR";
};

// Memoised per (code, rounding-mode) so repeated renders don't rebuild formatters; a
// changed setting simply produces a new cache key. Number formatting itself is cheap —
// this only avoids re-resolving the Intl table on every row of a list page.
const fmtCache = new Map<string, Intl.NumberFormat>();
function formatter(rounded: boolean): Intl.NumberFormat {
  const code = currencyCode();
  const key = `${code}:${rounded ? "r" : "e"}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("nl-NL", { style: "currency", currency: code, ...(rounded ? { maximumFractionDigits: 0 } : {}) });
    fmtCache.set(key, f);
  }
  return f;
}

/** €12.345 → whole-euro display ("€ 12.345"). Used where a rounded presentation is wanted (bikes list). */
export const fmtPrice = (cents: number): string => formatter(true).format(Math.round(cents / 100));

/** Exact-cent display ("€ 12.345,67") — preserves the pre-#23 admin formatting of service/packages/invoices. */
export const fmtAmount = (cents: number): string => formatter(false).format(cents / 100);