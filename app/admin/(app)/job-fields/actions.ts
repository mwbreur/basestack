"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { actionRedirect } from "@/lib/actionRedirect";
import { createJobFieldDef, deleteJobFieldDef } from "@/lib/db";

/** Issue #23 §2 tail: optional custom fields on job records. Definitions are data —
 *  managed here under the settings perm; values are captured on the job detail page
 *  (jobs perm). Deleting a definition deletes its stored values (fail-safe semantics
 *  documented in lib/db.ts).
 *
 *  Validation failures REDIRECT with ?error= instead of throwing: an unhandled server-action
 *  error has no error boundary to catch it, so Next replaces the ENTIRE admin page with its
 *  default error screen (owner saw exactly that on /admin/job-fields — digest in server log). */

export async function createFieldDefAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const key = String(formData.get("key") ?? "");
  const label = String(formData.get("label") ?? "");
  const type = String(formData.get("type") ?? "text");
  const required = formData.get("required") === "on";
  const options = String(formData.get("options") ?? "");
  const result = createJobFieldDef({ key, label, type, required, options });
  if (result.error) await actionRedirect(`/admin/job-fields?error=${encodeURIComponent(result.error)}`);
  revalidatePath("/admin/job-fields");
  revalidatePath("/admin/service"); // a newly defined field shows on job detail pages
}

export async function deleteFieldDefAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const key = String(formData.get("key") ?? "");
  const result = deleteJobFieldDef(key);
  if (result.error) await actionRedirect(`/admin/job-fields?error=${encodeURIComponent(result.error)}`);
  revalidatePath("/admin/job-fields");
  revalidatePath("/admin/service"); // stored values for the removed field are gone
}