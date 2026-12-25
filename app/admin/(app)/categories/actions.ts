"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import {
  createCategory, setCategoryArchived, deleteCategory, renameCategory,
  upsertFieldDefinition, setFieldActive, archiveField, deleteFieldDefinition,
  getAdminLang,
} from "@/lib/db";
import { t } from "@/lib/admin-i18n";

export type CategoryActionResult = { ok?: true; error?: string };

/** Issue #27: admin-managed vehicle categories. Categories and their fields are data, not code —
 *  the UI never hardcodes a name, destructive actions guard in lib/db.ts (archiving keeps history,
 *  deleting requires the row to be unused). */

export async function createCategoryAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const label = String(formData.get("label") ?? "").trim();
  const sortOrder = Number(formData.get("sort_order") ?? 0);
  const res = createCategory(slug, label, Number.isFinite(sortOrder) ? sortOrder : 0);
  revalidatePath("/admin/categories");
  revalidatePath("/motoren");
  if (!res.ok) throw new Error(res.error);
}

export async function setCategoryArchivedAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const archived = formData.get("archived") === "1";
  const res = setCategoryArchived(id, !archived);
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
  revalidatePath("/motoren");
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const res = deleteCategory(id);
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
  revalidatePath("/motoren");
}

export async function setCategorySortAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const sortOrder = Number(formData.get("sort_order"));
  if (!Number.isFinite(id) || !Number.isFinite(sortOrder)) throw new Error(t(lang, "categories.invalidSortValue"));
  const res = renameCategory(id, Math.trunc(sortOrder));
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
}

/* ── Field definitions per category ─────────────────────────────────────── */

export async function upsertFieldDefinitionAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const categoryId = Number(formData.get("category_id"));
  const key = String(formData.get("field_key") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  const type = String(formData.get("type") ?? "text").trim();
  const required = formData.get("required") === "on";
  const unit = String(formData.get("unit") ?? "").trim();
  const options = String(formData.get("options") ?? "[]");
  const sortOrder = Number(formData.get("sort_order") ?? 0);
  const res = upsertFieldDefinition(categoryId, key, label, type, required, unit, options, Number.isFinite(sortOrder) ? sortOrder : 0);
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
  revalidatePath("/motoren");
}

export async function setFieldActiveAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const active = formData.get("active") === "1";
  const res = setFieldActive(id, active);
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
}

export async function archiveFieldAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const res = archiveField(id); // removes nothing; stored historical values are preserved
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
}

export async function deleteFieldDefinitionAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const res = deleteFieldDefinition(id); // blocked while the field still has stored values
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/categories");
}
