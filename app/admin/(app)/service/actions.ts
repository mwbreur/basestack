"use server";

import { post } from "@/lib/invoices";
import { resolveVatRate } from "@/lib/invoice-defaults";
import { revalidatePath } from "next/cache";
import { actionRedirect } from "@/lib/actionRedirect";
import { requirePerm } from "@/lib/auth";
import {
  createServiceJob, deleteServiceJob, addPartToJob, addLaborToJob, deleteJobItem,
  saveInvoice, deleteInvoice,
  applyTemplateToJob, listTemplateItems, listJobTemplates, setJobStatus, listJobStatuses,
  listJobFieldDefs, setJobFieldValue, getAdminLang,
} from "@/lib/db";
import { t } from "@/lib/admin-i18n";

/** Money inputs are typed in euros (step=0.01) — convert to cents, robust against empty/garbage. */
const toCents = (v: FormDataEntryValue | null): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

const jobPath = (jobId: number) => `/admin/service/${jobId}`;
const revalidateJob = (jobId: number) => { revalidatePath(jobPath(jobId)); revalidatePath("/admin/service"); };

/** Create a service job (repair/APK/work order). Customer name optional — empty means "nobody".
 *  Issue #23 §2: an optional template_id pre-fills the job with the template's items
 *  (validated before the job row is created so a bad id can't leave a blank job behind). */
export async function createServiceJobAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("jobs");
  const lang = getAdminLang(username);
  const bikeRaw = String(formData.get("bike_id") ?? "");
  const bikeId = bikeRaw !== "" && Number.isFinite(Number(bikeRaw)) ? Number(bikeRaw) : null;
  const customerName = String(formData.get("customer_name") ?? "").trim().slice(0, 120) || null;
  const description = String(formData.get("description") ?? "").trim().slice(0, 2000);
  const templateRaw = String(formData.get("template_id") ?? "");
  let templateId: number | null = null;
  if (templateRaw !== "") {
    const parsed = Number(templateRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(t(lang, "service.invalidTemplateId"));
    templateId = Math.trunc(parsed);
    const items = listTemplateItems(templateId);
    if (items.length === 0) throw new Error(t(lang, "service.templateNotFound"));
  }
  const id = createServiceJob(bikeId, customerName, description);
  if (templateId !== null) applyTemplateToJob(id, templateId); // copies template items into the job
  revalidatePath("/admin/service");
  // jump straight into the new job so parts/labor can be added immediately
  const { redirect } = await import("next/navigation");
  await actionRedirect(jobPath(id));
}

/** Issue #23 §2: apply a saved job template to an existing job (adds its items). */
export async function applyTemplateToJobAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("jobs");
  const lang = getAdminLang(username);
  const jobId = Number(formData.get("job_id"));
  const templateId = Number(formData.get("template_id"));
  if (!Number.isFinite(jobId) || jobId <= 0) throw new Error(t(lang, "service.invalidJobId"));
  if (!Number.isFinite(templateId) || templateId <= 0) throw new Error(t(lang, "service.invalidTemplateId"));
  applyTemplateToJob(Math.trunc(jobId), Math.trunc(templateId));
  revalidatePath(jobPath(Math.trunc(jobId)));
}

/** Issue #23 §4: move a job to another configured workflow status. Enforcement lives in
 *  setJobStatus (lib/db.ts): a status blocks moves only when its admin defined outgoing
 *  transitions; the card on the job page only offers the allowed targets. */
export async function setJobStatusAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("jobs");
  const lang = getAdminLang(username);
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId) || jobId <= 0) throw new Error(t(lang, "service.invalidJobId"));
  const statusId = Number(formData.get("status_id"));
  if (!Number.isFinite(statusId) || statusId <= 0) throw new Error(t(lang, "service.invalidStatusId"));
  const target = listJobStatuses().find((s) => s.id === Math.trunc(statusId));
  if (!target) throw new Error(t(lang, "service.statusNotConfigured"));
  setJobStatus(Math.trunc(jobId), target.name);
  revalidatePath(jobPath(Math.trunc(jobId)));
  revalidatePath("/admin/service");
}

export async function deleteServiceJobAction(formData: FormData): Promise<void> {
  await requirePerm("jobs");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  deleteServiceJob(id);
  revalidatePath("/admin/service");
}

/** Add a catalog part (with quantity) to a job. */
export async function addPartItemAction(formData: FormData): Promise<void> {
  await requirePerm("jobs");
  const jobId = Number(formData.get("job_id"));
  const partId = Number(formData.get("part_id"));
  const qty = Math.max(1, Math.round(Number(formData.get("qty") ?? 1)) || 1);
  if (!Number.isFinite(jobId) || !Number.isFinite(partId)) return;
  try { addPartToJob(jobId, partId, qty, String(formData.get("part_price") ?? ""), String(formData.get("part_description") ?? "")); } catch { return; }
  revalidateJob(jobId);
}

/** Add a labor line (description + cost in euros). */
export async function addLaborItemAction(formData: FormData): Promise<void> {
  await requirePerm("jobs");
  const jobId = Number(formData.get("job_id"));
  const label = String(formData.get("label") ?? "").trim().slice(0, 200);
  if (!Number.isFinite(jobId) || !label) return;
  addLaborToJob(jobId, label, toCents(formData.get("cost")));
  revalidateJob(jobId);
}

export async function deleteJobItemAction(formData: FormData): Promise<void> {
  await requirePerm("jobs");
  const itemId = Number(formData.get("item_id"));
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(itemId) || !Number.isFinite(jobId)) return;
  deleteJobItem(itemId);
  revalidateJob(jobId);
}

export async function postInvoiceAction(data:FormData){
 await requirePerm("invoices")
 const jobId=Number(data.get("job_id"))
 const id=Number(data.get("invoice_id"))
 const kind=data.get("kind")
 if(!Number.isSafeInteger(jobId)||!Number.isSafeInteger(id)||(kind!=="invoice"&&kind!=="credit"))return
 const result=post(jobId,id,kind==="credit",String(data.get("version")))
 revalidateJob(jobId)
 await actionRedirect(jobPath(jobId)+"?posting="+result)
}

export async function saveInvoiceAction(formData: FormData): Promise<void> {
  await requirePerm("invoices");
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId)) return;
  const text = (name: string, max: number) => String(formData.get(name) ?? "").trim().slice(0, max) || null;
  // Empty VAT falls back to the business default (issue #23 §3); garbage still aborts.
  const vatRaw = String(formData.get("vat_rate") ?? "").trim() || String(resolveVatRate());
  if(!/^\d{1,3}(\.\d{1,2})?$/.test(vatRaw)||Number(vatRaw)>100)return
  const vatRate = Number(vatRaw);
  // Invoice mailing (2026-12-28): recipient address for server-side factuur e-mail. A malformed
  // address is stored as empty rather than rejected — the whole form must not fail on a typo,
  // and the mailto fallback keeps working regardless.
  const emailRaw = String(formData.get("customer_email") ?? "").trim().slice(0, 120);
  const customerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw : null;
  const address = {
    customer_city: text("customer_city", 80),
    customer_postcode: text("customer_postcode", 16),
    customer_street: text("customer_street", 200),
    customer_house_number: text("customer_house_number", 12),
    customer_addition: text("customer_addition", 24),
  };
  const street = [address.customer_street, address.customer_house_number, address.customer_addition].filter(Boolean).join(" ");
  const city = [address.customer_postcode, address.customer_city].filter(Boolean).join(" ");
  saveInvoice(jobId, {
    customer_name: text("customer_name", 120),
    customer_email: customerEmail,
    ...address,
    customer_address: [street, city].filter(Boolean).join(", ") || text("customer_address", 200),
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
  await requirePerm("invoices");
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId)) return;
  deleteInvoice(jobId);
  revalidateJob(jobId);
}

/** Issue #23 §2 tail: save the custom-field values of ONE job (jobs-gated; definitions are
 *  managed under settings on /admin/job-fields). Values are keyed by definition key, so a
 *  later delete of the def prunes its stored rows — no migration bookkeeping needed. */
export async function saveJobFieldValuesAction(formData: FormData): Promise<void> {
  const { username } = await requirePerm("jobs");
  const lang = getAdminLang(username);
  const jobId = Number(formData.get("job_id"));
  if (!Number.isFinite(jobId) || jobId <= 0) throw new Error(t(lang, "service.invalidJobId"));
  const id = Math.trunc(jobId);
  for (const d of listJobFieldDefs()) {
    setJobFieldValue(id, d.field_key, String(formData.get(`def_${d.id}`) ?? ""));
  }
  revalidatePath(jobPath(id));
}
