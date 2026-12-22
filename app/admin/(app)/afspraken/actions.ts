"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

/** Delete an appointment row. */
export async function deleteAppointmentAction(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  db.prepare("DELETE FROM appointments WHERE id = ?").run(id);
  revalidatePath("/admin/afspraken");
}