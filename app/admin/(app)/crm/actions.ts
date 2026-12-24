"use server";

import { revalidatePath } from "next/cache";
import { addEntryNote, convertEnquiryToAppointment, deleteEntryNote, setCustomerInfo, setEnquiryOwner, setEnquiryStatus, updateEntryNote } from "@/lib/db";
import { currentUser, requirePerm } from "@/lib/auth";

type Entity = "inkoop" | "afspraak";

const parse = (formData: FormData) => ({
  entity: (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity,
  id: Number(formData.get("id")),
});

/** Save the customer's address/postcode on an inkoop request or afspraak (CRM fields). */
export async function saveCustomerInfoAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const { entity, id } = parse(formData);
  if (!Number.isFinite(id)) return;
  setCustomerInfo(entity, id, String(formData.get("address") ?? "").trim().slice(0, 200), String(formData.get("postcode") ?? "").trim().slice(0, 20));
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

/** Append a progress note (besproken informatie) to an entry — timestamped log per customer case. */
export async function addEntryNoteAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const { entity, id } = parse(formData);
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  if (!Number.isFinite(id) || !note) return;
  addEntryNote(entity, id, note);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

export async function deleteEntryNoteAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const entity = (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity;
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteEntryNote(id);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

/** Edit an existing progress note in place (the 'Aanpassen' button on EntryCrm). */
export async function updateEntryNoteAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const entity = (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity;
  const id = Number(formData.get("id"));
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  if (!Number.isFinite(id) || !note) return;
  updateEntryNote(id, note);
  revalidatePath(entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
}

/* ── Issue #28: unified enquiry pipeline statuses + ownership + conversion ── */

function parseEnquiryId(formData: FormData): { entity: Entity; id: number } | null {
  const entity = (formData.get("entity") === "afspraak" ? "afspraak" : "inkoop") as Entity;
  const id = Number(formData.get("id"));
  return Number.isFinite(id) ? { entity, id } : null;
}

/** Set pipeline status on one enquiry; invalid values are rejected server-side. */
export async function setEnquiryStatusAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const parsed = parseEnquiryId(formData);
  if (!parsed) return;
  const status = String(formData.get("status") ?? "");
  const user = await currentUser();
  setEnquiryStatus(parsed.entity, parsed.id, status, user?.username ?? null);
  revalidatePath(parsed.entity === "inkoop" ? "/admin/inkoop" : "/admin/afspraken");
  revalidatePath("/admin/crm");
}

/** Assign or clear the owner of an enquiry (owner = follow-up responsibility). */
export async function setEnquiryOwnerAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const parsed = parseEnquiryId(formData);
  if (!parsed) return;
  const owner = String(formData.get("owner") ?? "").trim();
  const user = await currentUser();
  const actor = user?.username ?? null;
  const result = setEnquiryOwner(parsed.entity, parsed.id, owner || null, actor);
  if (!result.ok) return;
  revalidatePath("/admin/crm");
}

/** Convert an inkoop enquiry into a concrete afspraak without re-entering contact data. */
export async function convertEnquiryAction(formData: FormData): Promise<void> {
  await requirePerm("customers");
  const parsed = parseEnquiryId(formData);
  if (!parsed || parsed.entity !== "inkoop") return;
  const user = await currentUser();
  const actor = user?.username ?? null;
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  const result = convertEnquiryToAppointment(parsed.entity, parsed.id, actor);
  if (!result.ok) return;
  revalidatePath("/admin/inkoop");
  revalidatePath("/admin/afspraken");
  revalidatePath("/admin/crm");
}
