"use server";

import fs from "node:fs";
import { actionRedirect } from "@/lib/actionRedirect";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { requirePerm } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db";
import { safeAnnouncementHref } from "@/lib/announcement";
import { saveUploadedFile } from "@/lib/uploads";

/** Every public page reads through lib/site.ts, so one revalidation makes all changes live. */
function revalidateSite(): void {
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
}

function setIfPresent(formData: FormData, key: string): void {
  const v = String(formData.get(key) ?? "").trim();
  // empty input clears the override → the default value shows again (see lib/site.ts)
  if (v) setSetting(key, v);
  else setSetting(key, "");
}

export async function saveContactAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  for (const key of ["contact_phone", "contact_whatsapp", "contact_email", "address_street", "address_zip", "address_city", "kvk_number", "btw_id"]) {
    setIfPresent(formData, key);
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function saveSocialsAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  for (const key of ["social_instagram", "social_facebook", "social_youtube", "social_tiktok"]) {
    setIfPresent(formData, key);
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** Issue #38B: the announcement strip above the public site chrome (components/AnnouncementStrip.tsx). */
export async function saveAnnouncementAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  // unchecked checkbox sends no field at all → deterministic "false" (no setIfPresent ambiguity)
  const enabled = formData.get("announcement_enabled") === "true";
  setSetting("announcement_enabled", enabled ? "true" : "false");
  const text = String(formData.get("announcement_text") ?? "").trim();
  setSetting("announcement_text", text); // empty input clears the override (same convention as the other keys)
  const href = safeAnnouncementHref(String(formData.get("announcement_dest") ?? "")) ?? "";
  setSetting("announcement_dest", href); // invalid/empty → no link on the strip
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function saveBrandingAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const name = String(formData.get("site_name") ?? "").trim();
  setSetting("site_name", name); // empty input clears the override → default name returns
  revalidateSite();
  await actionRedirect("/admin/settings");
}

async function readImage(formData: FormData): Promise<File> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return actionRedirect("/admin/settings");
  return file;
}

export async function uploadLogoAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, "site");
  setSetting("brand_logo", relPath);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function uploadFaviconAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const { relPath } = await saveUploadedFile(file, "site");
  setSetting("brand_favicon", relPath);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

/** The hero prefers uploads/hero.webp when it exists (see app/(public)/page.tsx). */
export async function uploadBannerAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const file = await readImage(formData);
  const buf = Buffer.from(await file.arrayBuffer());
  let img = sharp(buf).rotate();
  const meta = await img.metadata();
  if (meta.width && meta.width > 1920) img = img.resize(1920);
  const out = path.join(process.cwd(), "uploads", "hero.webp");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, await img.webp({ quality: 82 }).toBuffer());
  revalidateSite();
  await actionRedirect("/admin/settings");
}

export async function resetBannerAction(): Promise<void> {
  await requirePerm("settings");
  const p = path.join(process.cwd(), "uploads", "hero.webp");
  if (fs.existsSync(p)) fs.unlinkSync(p);
  revalidateSite();
  await actionRedirect("/admin/settings");
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function saveColorsAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  for (const key of ["theme_volt", "theme_ink", "theme_panel", "theme_edge"]) {
    const v = String(formData.get(key) ?? "").trim().toLowerCase();
    if (HEX.test(v)) setSetting(key, v);
    else setSetting(key, ""); // invalid/empty → fall back to the shipped theme
  }
  revalidateSite();
  await actionRedirect("/admin/settings");
}
