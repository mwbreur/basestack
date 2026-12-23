"use server";

import { revalidatePath } from "next/cache";
import { addEntryNote, deleteEntryNote, setCustomerInfo, updateEntryNote } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

type Entity = "inkoop" | "afspraak";

const parse = (formData: FormData) => ({
  entity: (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity,
  id: Number(formData.get("id")),
});

/** Save the customer's address/postcode on an inkoop request or afspraak (CRM fields). */
export async function saveCustomerInfoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const { entity, id } = parse(formData);
  if (!Number.isFinite(id)) return;
  setCustomerInfo(entity, id, String(formData.get("address") ?? "").trim().slice(0, 200), String(formData.get("postcode") ?? "").trim().slice(0, 20));
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

/** Append a progress note (besproken informatie) to an entry — timestamped log per customer case. */
export async function addEntryNoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const { entity, id } = parse(formData);
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  if (!Number.isFinite(id) || !note) return;
  addEntryNote(entity, id, note);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

export async function deleteEntryNoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const entity = (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity;
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteEntryNote(id);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

/** Edit an existing progress note in place (the 'Aanpassen' button on EntryCrm). */
export async function updateEntryNoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const entity = (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity;
  const id = Number(formData.get("id"));
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  if (!Number.isFinite(id) || !note) return;
  updateEntryNote(id, note);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}
