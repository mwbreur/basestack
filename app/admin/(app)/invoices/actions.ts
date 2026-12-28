"use server";

/**
 * Server actions for Admin ▸ Facturen — invoice mailing (owner request 2026-12-28).
 *
 * Gate: every action re-checks requirePerm("invoices") server-side — the UI only hides,
 * it never decides security (issue #30 convention, same as nieuwsbrief/actions.ts).
 * Results come back as redirect query params so the page renders them through t(lang) —
 * no hardcoded strings cross languages.
 */
import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { getAdminLang } from "@/lib/db";
import { sendInvoiceEmail } from "@/lib/invoice-mail";
import { absPath } from "@/lib/absPath";

const back = (q: string): Promise<never> => {
  const query = q.startsWith("&") ? `?${q.slice(1)}` : q;
  return redirect(absPath(`/admin/invoices${query}`));
};

/** Send a posted invoice to the customer address frozen in its snapshot, over the SMTP
 *  config stored for the newsletter. Credit notes are never mailed (same rule as the job
 *  page): this action only ever resolves the 'invoice' document of a job. */
export async function sendInvoiceEmailAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("invoices");
  const jobId = Number(formData.get("job_id"));
  if (!Number.isSafeInteger(jobId) || jobId <= 0) return back("&err=" + encodeURIComponent("invoices.mailInvalidJob"));
  const lang = getAdminLang(username);
  try {
    const result = await sendInvoiceEmail(jobId, lang);
    if (result.status === "no-email") return back("&err=" + encodeURIComponent("invoices.mailNoEmail"));
    if (result.status === "no-smtp") return back("&err=" + encodeURIComponent("invoices.mailSmtpMissing"));
    const q = new URLSearchParams({ mail: "sent", to: result.to });
    return redirect(absPath(`/admin/invoices?${q.toString()}`));
  } catch (e) {
    // SMTP failures carry the server's own reply (AUTH hints etc.) — surface as-is; t()
    // falls through unknown keys, so a raw message renders unchanged.
    return back("&err=" + encodeURIComponent(e instanceof Error ? e.message : "SMTP error"));
  }
}