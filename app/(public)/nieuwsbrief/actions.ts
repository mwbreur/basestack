"use server";
import { getPublicLang, t } from "@/lib/public-i18n";

import { addNewsletter } from "@/lib/db";
import { throttle, isHoneypot } from "@/lib/abuse";

/** Newsletter signup submitted from the footer. Returns an error string or nothing on success. */
export async function subscribeAction(formData: FormData): Promise<{ error?: string }> {
  const lang = await getPublicLang();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: t(lang, "form.errors.email") };
  // Abuse controls (issue #9): honeypot + per-form rate limit. Duplicates are already
  // handled idempotently by the UNIQUE email constraint ("Je staat al op de lijst.").
  if (isHoneypot(formData)) return {}; // bot trap — report success, write nothing
  const limit = await throttle("nieuwsbrief", 10, 60_000, { globalMax: 100 }); // issue #20: per-client buckets + form-wide circuit breaker
  if (!limit.ok) return { error: `Te veel aanvragen — probeer over ${limit.retryAfterSec} seconden opnieuw.` };
  const ok = addNewsletter(email);
  return ok ? {} : { error: t(lang, "newsletter.alreadyOnList") };
}
