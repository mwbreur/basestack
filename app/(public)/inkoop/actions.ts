"use server";
import { getPublicLang, t } from "@/lib/public-i18n";

import { addInkoop, addRequestPhoto } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { throttle, isDuplicate, isHoneypot } from "@/lib/abuse";

export interface InkoopResult { ok?: boolean; error?: string; errors?: Record<string, string> }

// Issue #11: request-level upload caps, enforced BEFORE any record is created so a
// rejected submission never leaves a partial inkoop request behind. The framework-level
// cap (next.config.ts experimental.serverActions.bodySizeLimit = 50mb) sits just above
// the aggregate limit below; per-file caps live in lib/uploads.ts (25 MB). Keep all three
// in sync with the reverse-proxy documentation in DEPLOY.md.
const MAX_PHOTOS = 6;
const MAX_AGGREGATE_BYTES = 48 * 1024 * 1024;

/** Submit a trade-in / purchase request with up to 6 photos. Called from the client InkoopForm. */
export async function submitInkoop(formData: FormData): Promise<InkoopResult> {
  const lang = await getPublicLang();
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const kenteken = String(formData.get("kenteken") ?? "").trim().toUpperCase();
  const mileage = Number(String(formData.get("mileage") ?? "").replace(",", "."));
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 2000);
  const address = String(formData.get("address") ?? "").trim().slice(0, 200);
  const postcode = String(formData.get("postcode") ?? "").trim().toUpperCase().slice(0, 10);

  // collect ALL validation failures so every problem shows under its own field at once
  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = t(lang, "form.errors.name");
  if (!/^[+\d][\d\s()-]{6,19}$/.test(phone)) errors.phone = t(lang, "form.errors.phone");
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = t(lang, "form.errors.email");
  if (!/^[A-Z0-9]{2}[A-Z0-9]{2,6}$/.test(kenteken.replace(/[^A-Z0-9]/g, ""))) errors.kenteken = t(lang, "form.errors.kenteken");
  if (!Number.isFinite(mileage) || mileage < 0 || mileage > 999_999) errors.mileage = t(lang, "form.errors.mileage");
  if (!/^\d{4} ?[A-Za-z]{2}$/.test(postcode)) errors.postcode = t(lang, "form.errors.postcode");
  if (address.length < 2) errors.address = t(lang, "form.errors.address");
  if (Object.keys(errors).length) return { errors };

  // Abuse controls (issue #9): honeypot, per-form rate limit, content-fingerprint dedup.
  if (isHoneypot(formData)) return { ok: true }; // bot trap — report success, write nothing
  const limit = await throttle("inkoop", 3, 120_000, { globalMax: 30 }); // issue #20: per-client buckets + form-wide circuit breaker
  if (!limit.ok) return { error: `Te veel aanvragen — probeer over ${limit.retryAfterSec} seconden opnieuw.` };
  if (isDuplicate("inkoop", { name, phone, email, kenteken, mileage: String(mileage), address, postcode }, 60_000)) return { ok: true }; // exact retry within window — idempotent, no second request record

  // Issue #11 (PR #14): photo count/aggregate caps enforced before any record is created.
  const photos = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > MAX_PHOTOS) return { error: `Maximaal ${MAX_PHOTOS} foto's per aanvraag.` };
  const totalBytes = photos.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_AGGREGATE_BYTES) {
    const mb = Math.round(totalBytes / (1024 * 1024));
    return { error: `De totale foto-upload is ${mb}MB — maximum is ${MAX_AGGREGATE_BYTES / (1024 * 1024)}MB. Verklein de foto's en probeer het opnieuw.` };
  }

  let reqId: number;
  try {
    reqId = addInkoop({ name, phone, email, kenteken, mileage, notes, address, postcode });
  } catch {
    return { error: t(lang, "form.errors.generic") };
  }

  let saved = 0;
  for (const file of photos) {
    try {
      const { relPath } = await saveUploadedFile(file, `inkoop/${reqId}`);
      addRequestPhoto(reqId, relPath);
      saved++;
    } catch { /* skip bad individual uploads but keep the request */ }
  }

  return { ok: true };
}
