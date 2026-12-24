"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { setInkoopStatus, updateInkoopContact, addRequestPhoto, db } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";

export type ActionResult = { ok?: boolean; error?: string };

const VALID: Record<string, "nieuw" | "beoordeeld" | "geaccepteerd" | "afgekeurd"> = {
  nieuw: "nieuw", beoordeeld: "beoordeeld", geaccepteerd: "geaccepteerd", afgekeurd: "afgekeurd",
};

/** Change the status of an inkoop request from the inbox list. */
export async function setInkoopStatusAction(formData: FormData) {
  await requirePerm("customers");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status") ?? "");
  if (!Number.isFinite(id) || !(status in VALID)) return { error: "Ongeldige invoer." };

  try {
    setInkoopStatus(id, VALID[status]);
    revalidatePath("/admin/inkoop");
    revalidatePath("/admin");
    return { ok: true };
  } catch {
    return { error: "Status wijzigen mislukt." };
  }
}

/** Delete an inkoop request + its photos. */
export async function deleteInkoopAction(formData: FormData) {
  await requirePerm("customers");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: "Ongeldig id." };

  try {
    db.prepare("DELETE FROM request_photos WHERE request_id = ?").run(id);
    db.prepare("DELETE FROM inkoop_requests WHERE id = ?").run(id);
    revalidatePath("/admin/inkoop");
    revalidatePath("/admin");
    return { ok: true };
  } catch {
    return { error: "Verwijderen mislukt." };
  }
}

/** Correct the seller's phone/email on an inkoop request (readable + editable from the inbox). */
export async function updateInkoopContactAction(formData: FormData) {
  await requirePerm("customers");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: "Ongeldig id." };
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 40);
  const email = String(formData.get("email") ?? "").trim().slice(0, 120);
  try {
    updateInkoopContact(id, phone, email);
    revalidatePath("/admin/inkoop");
    return { ok: true };
  } catch {
    return { error: "Contact wijzigen mislukt." };
  }
}

/** Attach extra photos to a request — e.g. when the seller was asked for more/clearer pictures. */
export async function addRequestPhotosAction(formData: FormData) {
  await requirePerm("customers");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: "Ongeldig id." };
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: "Geen bestand gekozen." };
  let saved = 0;
  for (const file of files.slice(0, 12)) {
    try {
      const { relPath } = await saveUploadedFile(file, `inkoop/${id}`);
      addRequestPhoto(id, relPath);
      saved++;
    } catch { /* skip individual bad files, keep the rest */ }
  }
  revalidatePath("/admin/inkoop");
  return saved > 0 ? { ok: true } : { error: "Foto's opslaan mislukt." };
}