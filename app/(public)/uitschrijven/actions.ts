"use server";

/**
 * Public unsubscribe (owner request 2026-12-26). No session, no account: the link in a
 * sent newsletter carries HMAC-signed proof (lib/unsubscribe.ts) that this address really
 * was subscribed. GET shows a confirm card; the DELETE only runs on POST of that form.
 */
import { redirect } from "next/navigation";
import { deleteNewsletterByEmail } from "@/lib/db";
import { verifyUnsubscribeToken } from "@/lib/unsubscribe";
import { absPath } from "@/lib/absPath";

export async function unsubscribeConfirmAction(formData: FormData): Promise<void> {
  const email = String(formData.get("e") ?? "").trim().toLowerCase();
  const token = String(formData.get("t") ?? "");
  if (!email || !verifyUnsubscribeToken(email, token)) {
    return redirect(absPath(`/uitschrijven?status=invalid`));
  }
  deleteNewsletterByEmail(email);
  return redirect(absPath(`/uitschrijven?status=done`));
}