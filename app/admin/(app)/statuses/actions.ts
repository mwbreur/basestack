"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { createJobStatus, deleteJobStatus, replaceStatusTransitions, getAdminLang } from "@/lib/db";
import { t } from "@/lib/admin-i18n";

/** Issue #23 §4: configurable job workflow statuses. Enforcement is per-status and
 *  configuration-driven: a status only blocks moves when its admin explicitly defines
 *  outgoing transitions (see the block header in lib/db.ts). */

export async function createStatusAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const name = String(formData.get("name") ?? "");
  const positionRaw = String(formData.get("position") ?? "").trim();
  const position = positionRaw === "" ? undefined : Number(positionRaw);
  createJobStatus(name, position);
  revalidatePath("/admin/statuses");
}

export async function deleteStatusAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id) || id <= 0) throw new Error(t(lang, "statuses.invalidId"));
  deleteJobStatus(Math.trunc(id));
  revalidatePath("/admin/statuses");
  revalidatePath("/admin/service"); // jobs that held this status are now untracked (status NULL)
}

export async function saveTransitionsAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const fromId = Number(formData.get("from_id"));
  if (!Number.isFinite(fromId) || fromId <= 0) throw new Error(t(lang, "statuses.invalidSource"));
  const toIds = formData.getAll("to_id").map((n) => Number(n));
  replaceStatusTransitions(Math.trunc(fromId), toIds.filter((n) => Number.isInteger(n)));
  revalidatePath("/admin/statuses");
  revalidatePath("/admin/service"); // a job's allowed moves may have changed
}