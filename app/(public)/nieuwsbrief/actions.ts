"use server";

import { addNewsletter } from "@/lib/db";

/** Newsletter signup submitted from the footer. Returns an error string or nothing on success. */
export async function subscribeAction(formData: FormData): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Vul een geldig e-mailadres in." };
  const ok = addNewsletter(email);
  return ok ? {} : { error: "Je staat al op de lijst." };
}
