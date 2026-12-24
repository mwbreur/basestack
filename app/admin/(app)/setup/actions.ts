"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { actionRedirect } from "@/lib/actionRedirect";
import { setSetting } from "@/lib/db";

/**
 * Issue #23 §1: first-run setup wizard (/admin/setup).
 *
 * Writes the SAME settings keys the existing admin pages use (site_name, contact_*,
 * address_*, hours, currency_code) so there is exactly one source of truth — the
 * wizard is only a guided form over those keys, nothing extra is stored except the
 * `setup_completed` flag itself, which makes the wizard self-dismissing (the page
 * redirects to /admin once it is set).
 */

const CURRENCY_RE = /^[A-Z]{3}$/; // same validation as saveCurrencyAction
const DAY_KEYS = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const; // same field names as /admin/uren

/** Write a text setting only when the owner actually typed something (empty = keep the shipped default). */
function setIfFilled(key: string, raw: unknown, max = 200): void {
  const v = String(raw ?? "").trim().slice(0, max);
  if (v) setSetting(key, v);
}

export async function completeSetupAction(formData: FormData): Promise<void> {
  await requirePerm("settings");

  // Stap 1 — bedrijfsnaam
  setIfFilled("site_name", formData.get("site_name"), 120);

  // Stap 2 — contactgegevens
  setIfFilled("contact_phone", formData.get("contact_phone"), 40);
  setIfFilled("contact_email", formData.get("contact_email"), 120);
  setIfFilled("contact_whatsapp", formData.get("contact_whatsapp"), 30);

  // Stap 3 — adres
  setIfFilled("address_street", formData.get("address_street"), 120);
  setIfFilled("address_zip", formData.get("address_zip"), 20);
  setIfFilled("address_city", formData.get("address_city"), 80);
  setIfFilled("address_country", formData.get("address_country"), 80);

  // Stap 4 — openingstijden: all seven days or nothing (mirrors saveHours in /admin/uren)
  const times = DAY_KEYS.map((k) => String(formData.get(k) ?? "").trim().slice(0, 40));
  if (!times.some((t) => !t)) setSetting("hours", JSON.stringify(times));

  // Stap 5 — valuta (validated exactly like saveCurrencyAction; invalid/empty keeps the EUR default)
  const code = String(formData.get("currency_code") ?? "").toUpperCase().trim();
  if (CURRENCY_RE.test(code)) setSetting("currency_code", code);

  // Only now is the installation marked as configured — the wizard page itself
  // redirects to /admin once this key exists, so a partial run can always be resumed.
  setSetting("setup_completed", "true");

  revalidatePath("/", "layout"); // all public pages read through lib/site.ts / lib/hours.ts
  await actionRedirect("/admin");
}
