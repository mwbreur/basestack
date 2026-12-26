"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { actionRedirect } from "@/lib/actionRedirect"; // golden helper: basePath correct in BOTH dispatch modes (JS router vs 303 Location) — raw redirect(absPath()) doubled it live on :3001
import { createUser, setUserRole, deleteUsersAccount, logAudit } from "@/lib/db";
import { ROLES, type Role } from "@/lib/permissions";

/** Issue #30: staff account management. Owner-only (area "users"); every change is audit-logged.
 *  Golden rule (b153463): actions NEVER throw — failures redirect back with ?error= and the
 *  page renders an inline Alert, so a bad write can't swap the whole admin for the error screen. */

const back = (error?: string): Promise<never> =>
  actionRedirect("/admin/users" + (error ? `?error=${encodeURIComponent(error)}` : ""));

export async function createUserAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const name = String(formData.get("username") ?? "").trim();
  const pass = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!name || !pass || !ROLES.includes(role)) return back();
  try {
    createUser({ username: name, role, password: pass });
  } catch { /* unique constraint — an existing name simply fails the insert */
    return back("Die gebruikersnaam is al bezig — kies een andere.");
  }
  logAudit(username, "user.create", name, `role=${role}`);
  revalidatePath("/admin/users");
  return back();
}

export async function setUserRoleAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const target = String(formData.get("username") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!target || !ROLES.includes(role)) return back();
  const res = setUserRole(target, role, username);
  if (!res.ok) return back(res.error ?? "Rol wijzigen mislukt.");
  revalidatePath("/admin/users");
  return back();
}

export async function deleteAccountAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const target = String(formData.get("username") ?? "");
  if (!target) return back();
  const res = deleteUsersAccount(target, username);
  if (!res.ok) return back(res.error ?? "Verwijderen mislukt.");
  revalidatePath("/admin/users");
  return back();
}