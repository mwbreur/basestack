/** Formatting helpers shared by server components. */

const eur = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** €12.345,00 → "€ 12.345" (cents in, rounded display out). */
export const fmtPrice = (cents: number): string => eur.format(Math.round(cents / 100));