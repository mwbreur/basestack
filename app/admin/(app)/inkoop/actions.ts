"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { setInkoopStatus, updateInkoopContact, addRequestPhoto, db, getAdminLang } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { t } from "@/lib/admin-i18n";

export type ActionResult = { ok?: boolean; error?: string };

const VALID: Record<string, "nieuw" | "beoordeeld" | "geaccepteerd" | "afgekeurd"> = {
  nieuw: "nieuw", beoordeeld: "beoordeeld", geaccepteerd: "geaccepteerd", afgekeurd: "afgekeurd",
};

/** Change the status of an inkoop request from the inbox list. */
export async function setInkoopStatusAction(formData: FormData) {
  const { username } = await requirePerm("customers");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const status = String(formData.get("status") ?? "");
  if (!Number.isFinite(id) || !(status in VALID)) return { error: t(lang, "inkoop.invalidInput") };

  try {
    setInkoopStatus(id, VALID[status]);
    revalidatePath("/admin/inkoop");
    revalidatePath("/admin");
    return { ok: true };
  } catch {
    return { error: t(lang, "inkoop.statusUpdateFailed") };
  }
}

/** Delete an inkoop request + its photos. */
export async function deleteInkoopAction(formData: FormData) {
  const { username } = await requirePerm("customers");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: t(lang, "inkoop.invalidId") };

  try {
    db.prepare("DELETE FROM request_photos WHERE request_id = ?").run(id);
    db.prepare("DELETE FROM inkoop_requests WHERE id = ?").run(id);
    revalidatePath("/admin/inkoop");
    revalidatePath("/admin");
    return { ok: true };
  } catch {
    return { error: t(lang, "inkoop.deleteFailed") };
  }
}

/** Correct the seller's phone/email on an inkoop request (readable + editable from the inbox). */
export async function updateInkoopContactAction(formData: FormData) {
  const { username } = await requirePerm("customers");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: t(lang, "inkoop.invalidId") };
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 40);
  const email = String(formData.get("email") ?? "").trim().slice(0, 120);
  try {
    updateInkoopContact(id, phone, email);
    revalidatePath("/admin/inkoop");
    return { ok: true };
  } catch {
    return { error: t(lang, "inkoop.contactUpdateFailed") };
  }
}

/** Attach extra photos to a request — e.g. when the seller was asked for more/clearer pictures. */
export async function addRequestPhotosAction(formData: FormData) {
  const { username } = await requirePerm("customers");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: t(lang, "inkoop.invalidId") };
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: t(lang, "inkoop.noFileChosen") };
  let saved = 0;
  for (const file of files.slice(0, 12)) {
    try {
      const { relPath } = await saveUploadedFile(file, `inkoop/${id}`);
      addRequestPhoto(id, relPath);
      saved++;
    } catch { /* skip individual bad files, keep the rest */ }
  }
  revalidatePath("/admin/inkoop");
  return saved > 0 ? { ok: true } : { error: t(lang, "inkoop.photoSaveFailed") };
}