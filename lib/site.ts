import { getSetting } from "./db";

/**
 * Business contact details & branding.
 * Everything below is editable live via /admin/settings (Website-instellingen);
 * values fall back to the defaults here until the owner overrides them, so a
 * fresh install keeps working without any configuration.
 */
const str = (key: string, fallback: string): string => {
  const v = getSetting(key);
  return v && v.trim() ? v.trim() : fallback;
};

export const site = {
  get name() { return str("site_name", "MotoSchurink"); },
  get tagline() { return str("site_tagline", "Motorshop & Workshop"); },
  get city() { return str("site_city", "Enschede"); },
  get owner() { return str("site_owner", "Schurink"); },

  get phone() { return str("contact_phone", "+31 6 XX XX XX XX"); },        // tel: links + footer + nav chip
  get whatsapp() { return str("contact_whatsapp", "316XXXXXXXX"); },         // digits only, international format
  get email() { return str("contact_email", "info@motoschurink.nl"); },

  get address() {
    return {
      street: str("address_street", "Hoofdstraat 1"),
      zip: str("address_zip", "7500 AA"),
      city: str("address_city", "Enschede"),
      country: str("address_country", "Nederland"),
    };
  },

  get kvk() { return str("kvk_number", "KvK 12345678"); },
  get btw() { return str("btw_id", "BTW identifier NL123456789B01"); },

  hours: [
    { days: "ma – vr", time: "09:00 – 17:30" },
    { days: "za", time: "10:00 – 16:00" },
    { days: "wo", time: "gesloten" },
  ] as const,

  /** structured schedule (JS day indices: 0=zo … 6=za) for the live open/closed pill */
  openHours: [
    { days: [1, 2, 3, 4, 5], open: "09:00", close: "17:30" },
    { days: [6], open: "10:00", close: "16:00" },
  ] as { days: number[]; open: string; close: string }[],

  get socials(): Record<string, string> {
    return {
      instagram: str("social_instagram", "#"),
      facebook: str("social_facebook", "https://www.facebook.com/motoschurink/"),
      youtube: str("social_youtube", "https://www.youtube.com/@motoschurink"),
      tiktok: str("social_tiktok", "https://www.tiktok.com/@moto.schurink"),
    };
  },
};

export const waLink = (text = `Hallo, interesse in een motor bij ${site.name}`) => whatsappUrl(text);

/**
 * Split a brand name into two tones for the wordmark rendering.
 * "Moto Schurink" → head "Moto ", accent "Schurink";
 * camelCase "MotoSchurink" → head "Moto", accent "Schurink";
 * a single word ("Lego") → head "Lego", accent "" (rendered whole, no split).
 * Pure function so it is unit-testable without the DB.
 */
export function brandParts(name: string): { head: string; accent: string } {
  const n = name.trim();
  if (!n) return { head: "", accent: "" };
  const spaceIdx = n.lastIndexOf(" ");
  if (spaceIdx > 0 && spaceIdx < n.length - 1) {
    return { head: n.slice(0, spaceIdx + 1), accent: n.slice(spaceIdx + 1).trim() };
  }
  const camel = /^(.*?[a-z])([A-Z].*)$/.exec(n);
  if (camel && camel[1].length >= 2) return { head: camel[1], accent: camel[2] };
  return { head: n, accent: "" };
}

/** WhatsApp click-to-chat link (digits-only number) */
export function whatsappUrl(text: string) {
  return `https://wa.me/${site.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
