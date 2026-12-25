"use server";

import { revalidatePath } from "next/cache";
import { BLOCK_KINDS, deleteHomepageBlock, insertHomepageBlock, setBlockEnabled, updateHomepageBlock, getAdminLang, type BlockKind } from "@/lib/db";
import { t } from "@/lib/admin-i18n";
import { saveUploadedFile } from "@/lib/uploads";
import { requirePerm } from "@/lib/auth";
import { safeAnnouncementHref } from "@/lib/announcement";

/**
 * Issue #37 — admin CRUD for homepage content blocks (gallery items,
 * testimonials, FAQ entries, the about block and service highlights).
 * Every action re-checks the "settings" permission server-side; links go
 * through the announcement-strip validator so nothing dangerous can reach
 * the public page.
 */

function readCommon(formData: FormData) {
  const kind = String(formData.get("kind") ?? "") as BlockKind;
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  const author = String(formData.get("author") ?? "").trim().slice(0, 200);
  const ratingRaw = Number(formData.get("rating"));
  const rating = Number.isFinite(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5 ? Math.round(ratingRaw) : null;
  const sort = Math.min(999, Math.max(-999, Math.round(Number(formData.get("sort")) || 0)));
  const enabled = formData.get("enabled") ? 1 : 0;
  const featured = formData.get("featured") ? 1 : 0;
  // same validator as the announcement strip: only http(s) absolute or safe relative paths
  const link = safeAnnouncementHref(String(formData.get("link") ?? "")) ?? "";
  return { kind, title, body, author, rating, sort, enabled, featured, link };
}

async function readPhoto(formData: FormData): Promise<string | null> {
  const file = formData.get("photo");
  if (file instanceof File && file.size > 0) {
    try {
      const { relPath } = await saveUploadedFile(file, "blocks");
      return relPath;
    } catch {
      return null; // keep the block editable even when the photo fails (nieuws convention)
    }
  }
  return null;
}

export async function addBlockAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const { kind, title, body, author, rating, sort, enabled, featured, link } = readCommon(formData);
  if (!BLOCK_KINDS.includes(kind)) return;
  if (!title && !body) return; // a block needs at least something to show
  const imagePath = await readPhoto(formData);
  insertHomepageBlock({ kind, title, body, image_path: imagePath, link, author, rating, sort, enabled, featured });
  revalidatePath("/");
  revalidatePath("/admin/blokken");
}

export async function editBlockAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  const { title, body, author, rating, sort, enabled, featured, link } = readCommon(formData);
  if (!title && !body) return; // empty content would render an invisible card — keep the old
  let imagePath = String(formData.get("existing_image") || "") || null;
  const uploaded = await readPhoto(formData);
  if (uploaded) imagePath = uploaded; // a newly attached photo replaces the old one
  updateHomepageBlock(id, { title, body, image_path: imagePath, link, author, rating, sort, enabled, featured });
  revalidatePath("/");
  revalidatePath("/admin/blokken");
}

export async function removeBlockAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteHomepageBlock(id);
  revalidatePath("/");
  revalidatePath("/admin/blokken");
}

export async function toggleBlockAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  setBlockEnabled(id, !formData.get("current"));
  revalidatePath("/");
  revalidatePath("/admin/blokken");
}