"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";

/** Delete an appointment row. */
export async function deleteAppointmentAction(formData: FormData) {
  await requirePerm("appointments");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  db.prepare("DELETE FROM appointments WHERE id = ?").run(id);
  revalidatePath("/admin/afspraken");
}
import { redirect } from "next/navigation";
import { absPath } from "@/lib/absPath";
import { setSetting } from "@/lib/db";
import { states, parseSchedule } from "@/lib/scheduling";
export async function saveSchedule(data: FormData) {
  await requirePerm("appointments");
  const settings = parseSchedule(data);
  if (settings) {
    setSetting("schedule", JSON.stringify(settings));
    revalidatePath("/contact");
    revalidatePath("/admin/afspraken");
  }
  redirect(absPath("/admin/afspraken?result=" + (settings ? "ok" : "invalid")));
}
export async function changeStatus(data: FormData) {
  await requirePerm("appointments");
  const state = String(data.get("state"));
  if (!states.includes(state)) return;
  // Cancellation releases capacity and is terminal.
  db.prepare(
    "UPDATE appointments SET state=? WHERE id=? AND coalesce(state,'')!='geannuleerd'",
  ).run(state, Number(data.get("id")));
  revalidatePath("/admin/afspraken");
}
