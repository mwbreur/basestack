"use server";
import { getPublicLang, t } from "@/lib/public-i18n";

import { schedule, slots } from "@/lib/scheduling";
import { db } from "@/lib/db";
import { throttle, isHoneypot } from "@/lib/abuse";

export interface ContactResult {
  ok?: boolean;
  error?: string;
}

export async function getSlots(date: string, service: string) {
  const lang = await getPublicLang();
  if (typeof date !== "string" || typeof service !== "string") return [];
  const config = schedule();
  const type = config.types.find((t) => t.name === service);
  return type ? slots(date, type, config) : [];
}
export async function submitAppointment(
  formData: FormData,
): Promise<ContactResult> {
  const lang = await getPublicLang();
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const time = String(formData.get("time") ?? "").trim();
  const service = String(formData.get("service") ?? "").trim();
  const message = String(formData.get("message") ?? "")
    .trim()
    .slice(0, 2000);

  if (name.length < 2 || name.length > 150)
    return { error: t(lang, "form.errors.name") };
  if (!/^[+\d][\d\s()-]{6,19}$/.test(phone))
    return { error: t(lang, "form.errors.phone") };
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
    return { error: t(lang, "form.errors.email") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))
    return { error: t(lang, "contact.dateInvalid") };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return { error: t(lang, "contact.timeInvalid") };

  // Abuse controls (issue #9): honeypot, per-form rate limit, transactional retry detection.
  if (isHoneypot(formData)) return { ok: true }; // bot trap — report success, write nothing
  const limit = await throttle("contact", 5, 60_000, { globalMax: 50 }); // issue #20: per-client buckets + form-wide circuit breaker
  if (!limit.ok)
    return {
      error: `Te veel aanvragen — probeer over ${limit.retryAfterSec} seconden opnieuw.`,
    };
  const answer = String(formData.get("answer") ?? "").trim();
  try {
    return db
      .transaction(() => {
        const config = schedule();
        const type = config.types.find((t) => t.name === service);
        if (!type) return { error: t(lang, "contact.serviceUnavailable") };
        if (
          type.question &&
          (!answer ||
            answer.length > 500 ||
            formData.get("question") !== type.question)
        )
          return {
            error: t(lang, "contact.requiredMissing"),
          };
        const notes =
          (type.question ? type.question + ": " + answer + "\n" : "") + message;
        const preferred = date + "T" + time;
        const fields = [name, phone, email, preferred, service, notes];
        if (
          db
            .prepare(
              "SELECT 1 FROM appointments WHERE name=? AND phone=? AND email=? AND preferred_date=? AND service=? AND notes=? AND state='aangevraagd' AND created_at>=unixepoch()-60",
            )
            .get(...fields)
        )
          return { ok: true };
        if (!slots(date, type, config).includes(time))
          return {
            error: t(lang, "contact.slotConflict"),
          };
        db.prepare(
          "INSERT INTO appointments(name,phone,email,preferred_date,service,notes,reserved_minutes,state) VALUES(?,?,?,?,?,?,?,'aangevraagd')",
        ).run(...fields, type.minutes + type.buffer);
        return { ok: true };
      })
      .immediate();
  } catch {
    return { error: t(lang, "form.errors.generic") };
  }
}
