"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { absPath } from "@/lib/absPath";
import { requireAdmin } from "@/lib/auth";
import { setSetting } from "@/lib/db";

/** Save the public terms text (shown at /voorwaarden). Blank lines separate paragraphs; a leading
 *  "N." line becomes a section heading. Empty input bails out rather than wiping the page. */
export async function saveTermsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const text = String(formData.get("text") ?? "").trim().slice(0, 20000);
  if (!text) redirect(absPath("/admin/voorwaarden")); // nothing to save — go back without wiping
  setSetting("terms", text);
  revalidatePath("/voorwaarden");
  revalidatePath("/admin/voorwaarden");
}
