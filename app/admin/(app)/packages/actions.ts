"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { createPackage, updatePackage, setPackagePublished, setPackageArchived, deletePackage, reorderPackages } from "@/lib/db";

export type PackageActionResult = { ok?: true; error?: string };

/** Issue #26: admin CRUD for workshop service packages. Everything the public onderhoud
 *  page shows is data — nothing here is hardcoded. Visibility derives from the content
 *  state (published flag) so a draft can never masquerade as live. */

export async function createPackageAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const price_cents = Number(formData.get("price_cents") ?? 0);
  const duration_minutes = formData.get("duration_minutes");
  const vat_rate = Number(formData.get("vat_rate") ?? 0.21);
  const checklist = String(formData.get("checklist_steps") ?? "");
  if (!name) throw new Error("Naam is verplicht.");
  const res = createPackage({
    name,
    description,
    price_cents: Number.isFinite(price_cents) ? Math.round(price_cents) : 0,
    duration_minutes: duration_minutes == null || String(duration_minutes).trim() === "" ? null : Number(duration_minutes),
    vat_rate: Number.isFinite(vat_rate) ? vat_rate : 0.21,
    published: false, // always drafts first — the admin publishes explicitly
    checklist_steps: checklist.split("\n").map((s) => s.trim()).filter(Boolean),
    sort_order: 0,
  });
  if (!res.ok || res.id == null) throw new Error(res.error ?? "Aanmaken mislukt.");
  revalidatePath("/admin/packages");
}

export async function updatePackageAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const raw = Number(formData.get("id"));
  if (!Number.isInteger(raw) || raw <= 0) throw new Error("Ongeldige id.");
  const patch: Record<string, unknown> = {};
  if (formData.has("name")) patch.name = String(formData.get("name") ?? "");
  if (formData.has("description")) patch.description = String(formData.get("description") ?? "");
  const price = formData.get("price_cents");
  if (price != null && String(price).trim() !== "") patch.price_cents = Number(price);
  const dur = formData.get("duration_minutes");
  if (dur != null && String(dur).trim() !== "") patch.duration_minutes = Number(dur);
  const vat = formData.get("vat_rate");
  if (vat != null && String(vat).trim() !== "") patch.vat_rate = Number(vat);
  const steps = formData.get("checklist_steps");
  if (typeof steps === "string") patch.checklist_steps = steps.split("\n").map((s) => s.trim()).filter(Boolean);
  const label = formData.get("suggested_labor_label");
  if (typeof label === "string") patch.suggested_labor_label = label;
  const laborCents = formData.get("suggested_labor_cents");
  if (laborCents != null && String(laborCents).trim() !== "") patch.suggested_labor_cents = Number(laborCents);
  const partId = formData.get("suggested_part_id");
  if (partId != null && String(partId).trim() === "") patch.suggested_part_id = null;
  else if (partId != null) patch.suggested_part_id = Number(partId);
  const res = updatePackage(raw, patch);
  if (!res.ok) throw new Error(res.error ?? "Bijwerken mislukt.");
  revalidatePath("/admin/packages");
}

export async function setPackagePublishedAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("Ongeldige id.");
  const next = !formData.has("current"); // toggle from the current state
  const res = setPackagePublished(id, next);
  if (!res.ok) throw new Error(res.error ?? "Publiceren mislukt.");
  revalidatePath("/admin/packages");
  revalidatePath("/onderhoud");
}

export async function archivePackageAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("Ongeldige id.");
  const res = setPackageArchived(id, true);
  if (!res.ok) throw new Error(res.error ?? "Archiveren mislukt.");
  revalidatePath("/admin/packages");
  revalidatePath("/onderhoud");
}

export async function deletePackageAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("Ongeldige id.");
  const res = deletePackage(id);
  if (!res.ok) throw new Error(res.error ?? "Verwijderen mislukt.");
  revalidatePath("/admin/packages");
  revalidatePath("/onderhoud");
}

export async function reorderPackagesAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const order = String(formData.get("order") ?? "");
  const ids = Array.from(new Set(order.split(",").map((n) => Number(n)).filter(Number.isInteger)));
  if (!ids.length) throw new Error("Geen volgorde opgegeven.");
  const res = reorderPackages(ids);
  if (!res.ok) throw new Error(res.error ?? "Volgorde bijwerken mislukt.");
  revalidatePath("/admin/packages");
}
