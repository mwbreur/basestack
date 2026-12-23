"use server";

import { addAppointment } from "@/lib/db";
import { throttle, isDuplicate, isHoneypot } from "@/lib/abuse";

export interface ContactResult { ok?: boolean; error?: string }

/** Submit a WhatsApp-style appointment request from the contact page. */
export async function submitAppointment(formData: FormData): Promise<ContactResult> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const service = String(formData.get("service") ?? "Onderhoud").trim().slice(0, 80);
  const message = String(formData.get("message") ?? "").trim().slice(0, 2000);

  if (name.length < 2) return { error: "Vul een naam in." };
  if (!/^[+\d][\d\s()-]{6,19}$/.test(phone)) return { error: "Vul een geldig telefoonnummer in." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Vul een geldig e-mailadres in." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { error: "Kies een geldige datum." };
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Kies een geldige tijd (08:00–17:30)." };

  // Abuse controls (issue #9): honeypot, per-form rate limit, content-fingerprint dedup.
  if (isHoneypot(formData)) return { ok: true }; // bot trap — report success, write nothing
  const limit = await throttle("contact", 5, 60_000);
  if (!limit.ok) return { error: `Te veel aanvragen — probeer over ${limit.retryAfterSec} seconden opnieuw.` };
  if (isDuplicate("contact", { name, phone, email, date, time, service }, 60_000)) return { ok: true }; // exact retry within window — idempotent, no second record

try {
    addAppointment({ name, phone, email, preferred_date: date + "T" + time, notes: `Afspraak: ${service}. ${message}`.slice(0, 500) });
  } catch {
    return { error: "Er ging iets mis — probeer het opnieuw." };
  }

  return { ok: true };
}