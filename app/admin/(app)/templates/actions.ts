"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { t } from "@/lib/admin-i18n";
import { createJobTemplate, deleteJobTemplate, addTemplateItem, deleteTemplateItem, listTemplateItems, getAdminLang } from "@/lib/db";

/* Issue #23 §2: admin CRUD for reusable job templates. Parts are stored as catalogue
 * references (id) so their price re-resolves when the template is applied to a job;
 * labour rows carry their own label/qty/price. */

export async function createTemplateAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) throw new Error(t(lang, "templates.nameRequired"));
  createJobTemplate(name, description, []);
  revalidatePath("/admin/templates");
}

export async function deleteTemplateAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const raw = String(formData.get("id") ?? "");
  const id = Number(raw);
  if (!raw || !Number.isFinite(id)) throw new Error(t(lang, "templates.invalidTemplateId"));
  deleteJobTemplate(Math.trunc(id));
  revalidatePath("/admin/templates");
}

export async function addTemplateItemAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const templateId = Number(formData.get("template_id"));
  if (!Number.isFinite(templateId)) throw new Error(t(lang, "templates.invalidTemplateId"));
  const kind = String(formData.get("kind") ?? "");
  if (kind === "part") {
    const part_id = Number(formData.get("part_id"));
    const qty = Number(formData.get("qty") ?? 1);
    addTemplateItem(Math.trunc(templateId), { kind, part_id: Math.trunc(part_id), qty });
  } else if (kind === "labor") {
    const label = String(formData.get("label") ?? "");
    const qty = Number(formData.get("qty") ?? 1);
    const unit_price_cents = Number(formData.get("unit_price_cents") ?? 0);
    addTemplateItem(Math.trunc(templateId), { kind, label: label.trim(), qty, unit_price_cents });
  } else {
    throw new Error(t(lang, "templates.invalidItemType"));
  }
  revalidatePath("/admin/templates");
}

export async function removeTemplateItemAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("settings");
  const lang = getAdminLang(username);
  const templateId = Number(formData.get("template_id"));
  const itemId = Number(formData.get("item_id"));
  if (!Number.isFinite(templateId) || !Number.isFinite(itemId)) throw new Error(t(lang, "templates.invalidItemId"));
  deleteTemplateItem(Math.trunc(templateId), Math.trunc(itemId));
  revalidatePath("/admin/templates");
}
