"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { createJobFieldDef, deleteJobFieldDef } from "@/lib/db";

/** Issue #23 §2 tail: optional custom fields on job records. Definitions are data —
 *  managed here under the settings perm; values are captured on the job detail page
 *  (jobs perm). Deleting a definition deletes its stored values (fail-safe semantics
 *  documented in lib/db.ts). */

export async function createFieldDefAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const key = String(formData.get("key") ?? "");
  const label = String(formData.get("label") ?? "");
  const type = String(formData.get("type") ?? "text");
  const required = formData.get("required") === "on";
  const options = String(formData.get("options") ?? "");
  const result = createJobFieldDef({ key, label, type, required, options });
  if (result.error) throw new Error(result.error);
  revalidatePath("/admin/job-fields");
  revalidatePath("/admin/service"); // a newly defined field shows on job detail pages
}

export async function deleteFieldDefAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const key = String(formData.get("key") ?? "");
  const result = deleteJobFieldDef(key);
  if (result.error) throw new Error(result.error);
  revalidatePath("/admin/job-fields");
  revalidatePath("/admin/service"); // stored values for the removed field are gone
}