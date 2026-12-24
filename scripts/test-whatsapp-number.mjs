import assert from "node:assert/strict";
import { normalizeWhatsAppNumber, whatsappHref } from "../lib/whatsapp-number.mjs";

assert.equal(normalizeWhatsAppNumber("31612345678"), "31612345678");
assert.equal(normalizeWhatsAppNumber("+31 6 1234 5678"), "31612345678");
assert.equal(normalizeWhatsAppNumber("0031 6 1234 5678"), "31612345678");
assert.equal(normalizeWhatsAppNumber("316XXXXXXXX"), null);
assert.equal(normalizeWhatsAppNumber(""), null);
assert.equal(normalizeWhatsAppNumber("06 12345678"), null);
assert.equal(normalizeWhatsAppNumber("+31 6 ABCD 5678"), null);
assert.equal(normalizeWhatsAppNumber("+31+6+12345678"), null);
assert.equal(normalizeWhatsAppNumber("+31 )6( 12345678"), null);
assert.equal(normalizeWhatsAppNumber("+31 (6 1234 5678"), null);
assert.equal(normalizeWhatsAppNumber("1234567"), null);
assert.equal(normalizeWhatsAppNumber("1234567890123456"), null);
assert.equal(normalizeWhatsAppNumber(null), null);
assert.equal(
  whatsappHref("+31 (6) 1234-5678", "Hello Moto & welcome"),
  "https://wa.me/31612345678?text=Hello%20Moto%20%26%20welcome",
);
assert.equal(whatsappHref("316XXXXXXXX", "Hello"), null);

console.log("whatsapp-number: all 15 assertions passed");
