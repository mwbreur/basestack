"use server";

import { post } from "@/lib/invoices";
import { revalidatePath } from "next/cache";
import { actionRedirect } from "@/lib/actionRedirect";
import { requireAdmin } from "@/lib/auth";
import {
  createServiceJob, deleteServiceJob, addPartToJob, addLaborToJob, deleteJobItem,
  saveInvoice, deleteInvoice, issueInvoice, getInvoiceForJob, addCatalogItem, updateCatalogItem, deleteCatalogItem,
} from "@/lib/db";

/** Money inputs are typed in euros (step=0.01) — convert to cents, robust against empty/garbage. */
const toCents = (v: FormDataEntryValue | null): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

const jobPath = (jobId: number) => `/admin/service/${jobId}`;
const revalidateJob = (jobId: number) => { revalidatePath(jobPath(jobId)); revalidatePath("/admin/service"); };

/** Create a service job (repair/APK/work order). Customer name optional — empty means "nobody". */
export async function createServiceJobAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const bikeRaw = String(formData.get("bike_id") ?? "");
  const bikeId = bikeRaw !== "" && Number.isFinite(Number(bikeRaw)) ? Number(bikeRaw) : null;
  const customerName = String(formData.get("customer_name") ?? "").trim().slice(0, 120) || null;
  const description = String(formData.get("description") ?? "").trim().slice(0, 2000);
  const id = createServiceJob(bikeId, customerName, description);
  revalidatePath("/admin/service");
  // jump straight into the new job so parts/labor can be added immediately
  const { redirect } = await import("next/navigation");
  await actionRedirect(jobPath(id));
}

export async function deleteServiceJobAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteServiceJob(id);
  revalidatePath("/admin/service");
}

/** Add a catalog part (with quantity) to a job. */
export async function addPartItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const jobId = Number(formData.get("job_id"));
  const partId = Number(formData.get("part_id"));
  const qty = Math.max(1, Math.round(Number(formData.get("qty") ?? 1)) || 1);
  if (!Number.isFinite(jobId) || !Number.isFinite(partId)) return;
  try { addPartToJob(jobId, partId, qty); } catch { return; }
  revalidateJob(jobId);
}

/** Add a labor line (description + cost in euros). */
export async function addLaborItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const jobId = Number(formData.get("job_id"));
  const label = String(formData.get("label") ?? "").trim().slice(0, 200);
  if (!Number.isFinite(jobId) || !label) return;
  addLaborToJob(jobId, label, toCents(formData.get("cost")));
  revalidateJob(jobId);
}

export async function deleteJobItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const itemId = Number(formData.get("item_id"));
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(itemId) || !Number.isFinite(jobId)) return;
  deleteJobItem(itemId);
  revalidateJob(jobId);
}

export async function postInvoiceAction(data:FormData){
 await requireAdmin()
 const jobId=Number(data.get("job_id"))
 const id=Number(data.get("invoice_id"))
 const kind=data.get("kind")
 if(!Number.isSafeInteger(jobId)||!Number.isSafeInteger(id)||(kind!=="invoice"&&kind!=="credit"))return
 const result=post(jobId,id,kind==="credit",String(data.get("version")))
 revalidateJob(jobId)
 await actionRedirect(jobPath(jobId)+"?posting="+result)
}

export async function saveInvoiceAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId)) return;
  // Issue #21: an issued invoice is immutable — silently re-render, never overwrite the
  // frozen row (the db layer also guards, but a clean no-op keeps the action contract stable).
  if (getInvoiceForJob(jobId)?.issued_at) { revalidateJob(jobId); return; }
  const text = (name: string, max: number) => String(formData.get(name) ?? "").trim().slice(0, max) || null;
  const vatRaw = String(formData.get("vat_rate") ?? "").trim();
  if(!/^\d{1,3}(\.\d{1,2})?$/.test(vatRaw)||Number(vatRaw)>100)return
  const vatRate = Number(vatRaw);
  saveInvoice(jobId, {
    customer_name: text("customer_name", 120),
    customer_address: text("customer_address", 200),
    invoice_number: text("invoice_number", 40),
    invoice_date: text("invoice_date", 10),
    delivery_text: text("delivery_text", 120),
    vat_rate: vatRate,
    seller_name: text("seller_name", 120),
    seller_address: text("seller_address", 200),
    kvk_number: text("kvk_number", 40),
    btw_id: text("btw_id", 60),
    iban: text("iban", 40),
    payment_terms: text("payment_terms", 120),
    reference: text("reference", 120),
  });
  revalidateJob(jobId);
}

export async function deleteInvoiceAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId)) return;
  deleteInvoice(jobId);
  revalidateJob(jobId);
}

/** Issue (freeze) a draft factuur — after issuance the row is immutable (issue #21). */
export async function issueInvoiceAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId) || !jobId) return;
  try { issueInvoice(jobId); } catch (e) { console.error("[invoice] issue failed:", e); }
  revalidateJob(jobId);
}

/* ── Parts catalog management ── */
export async function addCatalogItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!name) return;
  addCatalogItem(name, toCents(formData.get("price")));
  revalidatePath("/admin/service");
}

export async function deleteCatalogItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteCatalogItem(id);
  revalidatePath("/admin/service");
}

export async function updateCatalogItemAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!Number.isFinite(id) || !name) return;
  updateCatalogItem(id, name, toCents(formData.get("price")));
  revalidatePath("/admin/service");
}
