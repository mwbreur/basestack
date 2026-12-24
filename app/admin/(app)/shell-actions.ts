"use server";

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { setAdminLang, setAdminDensity, getUser } from "@/lib/db";
import { absPath } from "@/lib/absPath";
import { normalizeAdminLang } from "@/lib/admin-i18n";

/** Issue #41: the acting admin switches their own back-office language.
 *  Persistence is per-user (users.admin_lang) so accounts never share a preference;
 *  unknown values normalize to the Dutch default, so a tampered form can't blank the UI. */
export async function setAdminLangAction(formData: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(absPath("/admin/login"));
  // Only existing accounts may store a preference (no ghost rows, no data loss on rename).
  if (!getUser(user.username)) redirect(absPath("/admin/login"));
  setAdminLang(user.username, normalizeAdminLang(String(formData.get("lang") ?? "")));
  redirect(absPath("/admin"));
}

/** Issue #24 §6: the acting admin sets their own table-density preference. Same contract as
 *  setAdminLangAction (#41): per-user column (users.admin_density), existing accounts only,
 *  unknown/tampered values normalize to the comfortable default server-side. */
export async function setAdminDensityAction(formData: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(absPath("/admin/login"));
  if (!getUser(user.username)) redirect(absPath("/admin/login"));
  setAdminDensity(user.username, String(formData.get("density") ?? ""));
  redirect(absPath("/admin"));
}
