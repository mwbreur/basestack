/**
 * Normalize a configured WhatsApp number to the digits-only international
 * format accepted by https://wa.me. Returns null for placeholders and
 * malformed/local numbers rather than rendering a broken contact action.
 */
export function normalizeWhatsAppNumber(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const compact = input.replace(/[\s.-]/g, "");
  // Allow one optional parenthesized digit group (e.g. +31 (6) 1234 5678),
  // but reject unbalanced or misplaced punctuation and all alphabetic placeholders.
  if (!/^\+?[0-9]+(?:\([0-9]+\))?[0-9]*$/.test(compact)) return null;

  let digits = compact.replace(/\D/g, "");
  if (compact.startsWith("00")) digits = digits.slice(2);

  // E.164 allows 8–15 digits and country codes cannot begin with zero.
  if (digits.length < 8 || digits.length > 15 || digits[0] === "0") return null;
  return digits;
}

export function whatsappHref(number, message) {
  const normalized = normalizeWhatsAppNumber(number);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
