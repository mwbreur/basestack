"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { createUser, setUserRole, deleteUsersAccount, logAudit } from "@/lib/db";
import { ROLES, type Role } from "@/lib/permissions";

/** Issue #30: staff account management. Owner-only (area "users"); every change is audit-logged. */

export async function createUserAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const name = String(formData.get("username") ?? "").trim();
  const pass = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!name || !pass || !ROLES.includes(role)) return;
  try {
    createUser({ username: name, role, password: pass });
    logAudit(username, "user.create", name, `role=${role}`);
  } catch { /* unique constraint — an existing name simply fails the insert */ }
  revalidatePath("/admin/users");
}

export async function setUserRoleAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const target = String(formData.get("username") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!target || !ROLES.includes(role)) return;
  const res = setUserRole(target, role, username);
  if (!res.ok) throw new Error(res.error ?? "could not change role");
  revalidatePath("/admin/users");
}

export async function deleteAccountAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("users");
  const target = String(formData.get("username") ?? "");
  if (!target) return;
  const res = deleteUsersAccount(target, username);
  if (!res.ok) throw new Error(res.error ?? "delete failed");
  revalidatePath("/admin/users");
}
