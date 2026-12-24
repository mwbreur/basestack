"use server";

import { revalidatePath } from "next/cache";
import { addNieuws, deleteNieuws, updateNieuwsPost, setTranslation } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { requirePerm } from "@/lib/auth";

/** Create a news post (title + body + optional photo) shown in the home page nieuws section. */
export async function addNieuwsPost(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (title.length < 2) return; // form inputs carry required/minLength as first line of defence

  const file = formData.get("photo");
  let imagePath: string | null = null;
  if (file instanceof File && file.size > 0) {
    try {
      const { relPath } = await saveUploadedFile(file, "nieuws");
      imagePath = relPath;
    } catch { /* keep the post even if the photo fails */ }
  }

  const newId = addNieuws(title, body, imagePath);
  // Issue #42: optional English overrides (blank clears any override — no-op on fresh posts).
  setTranslation("nieuws", newId, "title", "en", String(formData.get("title_en") ?? ""));
  setTranslation("nieuws", newId, "body", "en", String(formData.get("body_en") ?? ""));
  revalidatePath("/");
  revalidatePath("/admin/nieuws");
}

export async function removeNieuwsPost(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteNieuws(id);
  revalidatePath("/");
  revalidatePath("/admin/nieuws");
}

/** Edit an existing news post (title/body; a newly attached photo replaces the old one). */
export async function editNieuwsPost(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (title.length < 2) return; // keep the old title if the edit is empty

  let imagePath: string | null = String(formData.get("existing_image") || "") || null;
  const file = formData.get("photo");
  if (file instanceof File && file.size > 0) {
    try {
      const { relPath } = await saveUploadedFile(file, "nieuws");
      imagePath = relPath;
    } catch { /* keep the post editable even if the photo fails */ }
  }

  updateNieuwsPost(id, title, body, imagePath);
  // Issue #42: optional English overrides — blank input clears the override.
  setTranslation("nieuws", id, "title", "en", String(formData.get("title_en") ?? ""));
  setTranslation("nieuws", id, "body", "en", String(formData.get("body_en") ?? ""));
  revalidatePath("/");
  revalidatePath("/admin/nieuws");
}
