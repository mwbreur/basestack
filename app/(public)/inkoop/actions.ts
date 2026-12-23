"use server";

import { addInkoop, addRequestPhoto } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { throttle, isDuplicate, isHoneypot } from "@/lib/abuse";

export interface InkoopResult { ok?: boolean; error?: string; errors?: Record<string, string> }

/** Submit a trade-in / purchase request with up to 6 photos. Called from the client InkoopForm. */
export async function submitInkoop(formData: FormData): Promise<InkoopResult> {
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
  if (name.length < 2) errors.name = "Vul een naam in.";
  if (!/^[+\d][\d\s()-]{6,19}$/.test(phone)) errors.phone = "Vul een geldig telefoonnummer in.";
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = "Vul een geldig e-mailadres in.";
  if (!/^[A-Z0-9]{2}[A-Z0-9]{2,6}$/.test(kenteken.replace(/[^A-Z0-9]/g, ""))) errors.kenteken = "Kenteken lijkt niet geldig (bijv. AB-12-C).";
  if (!Number.isFinite(mileage) || mileage < 0 || mileage > 999_999) errors.mileage = "Kilometerstand moet een positief getal zijn.";
  if (!/^\d{4} ?[A-Za-z]{2}$/.test(postcode)) errors.postcode = "Vul een geldige postcode in (bijv. 1234 AB).";
  if (address.length < 2) errors.address = "Vul een adres in.";
  if (Object.keys(errors).length) return { errors };

  // Abuse controls (issue #9): honeypot, per-form rate limit, content-fingerprint dedup.
  // Photo processing stays sequential (concurrency 1); byte/count caps ship with issue #11 (PR #14).
  if (isHoneypot(formData)) return { ok: true }; // bot trap — report success, write nothing
  const limit = throttle("inkoop", 3, 120_000);
  if (!limit.ok) return { error: `Te veel aanvragen — probeer over ${limit.retryAfterSec} seconden opnieuw.` };
  if (isDuplicate("inkoop", { name, phone, email, kenteken, mileage: String(mileage), address, postcode }, 60_000)) return { ok: true }; // exact retry within window — idempotent, no second request record

  let reqId: number;
  try {
    reqId = addInkoop({ name, phone, email, kenteken, mileage, notes, address, postcode });
  } catch {
    return { error: "Er ging iets mis — probeer het opnieuw." };
  }

  const photos = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  let saved = 0;
  for (const file of photos.slice(0, 6)) {
    try {
      const { relPath } = await saveUploadedFile(file, `inkoop/${reqId}`);
      addRequestPhoto(reqId, relPath);
      saved++;
    } catch { /* skip bad individual uploads but keep the request */ }
  }

  return { ok: true };
}
