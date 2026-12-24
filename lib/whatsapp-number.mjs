/**
 * Normalize a configured WhatsApp number to the digits-only international
 * format accepted by https://wa.me. Returns null for placeholders and
 * malformed/local numbers rather than rendering a broken contact action.
 */
export function normalizeWhatsAppNumber(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  if (!input || !/^\+?[0-9\s().-]+$/.test(input)) return null;
  const opens = (input.match(/\(/g) ?? []).length;
  const closes = (input.match(/\)/g) ?? []).length;
  if (opens !== closes || opens > 1 || (closes && input.indexOf(")") < input.indexOf("("))) return null;

  let digits = input.replace(/\D/g, "");
  if (input.startsWith("00")) digits = digits.slice(2);

  // E.164 allows 8–15 digits and country codes cannot begin with zero.
  if (digits.length < 8 || digits.length > 15 || digits[0] === "0") return null;
  return digits;
}

export function whatsappHref(number, message) {
  const normalized = normalizeWhatsAppNumber(number);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
