"use server";

import { revalidatePath } from "next/cache";
import { actionRedirect } from "@/lib/actionRedirect";
import { requirePerm } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db, receiveBikePart, addCatalogItem, updateCatalogItem, deleteCatalogItem } from "@/lib/db";

/** Money inputs are typed in euros (step=0.01) — convert to cents, robust against empty/garbage. */
const toCents = (v: FormDataEntryValue | null): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};
const toQty = (v: FormDataEntryValue | null): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
};

/** Read the article fields shared by the add and edit forms. Incl/excl VAT amounts are
 *  derived in lib/db.ts from these two money inputs + the configured VAT rate — never entered here. */
function articleFields(formData: FormData) {
  return {
    askPrice: formData.get("ask_price") === "on",
    askDescription: formData.get("ask_description") === "on",
    buyPriceCents: toCents(formData.get("buy_price")),
    // Checkbox present ("on") = the entered buy amount is incl. btw; absent = excl.
    buyVatIncl: formData.get("buy_vat_incl") === "on",
    stockQty: toQty(formData.get("stock_qty")),
    wholesalerUrl: String(formData.get("wholesaler_url") ?? "").trim(),
    notitie: String(formData.get("notitie") ?? "").trim().slice(0, 2000),
  };
}

/* ── Parts catalog management (moved out of Service into Voorraad) ── */
export async function addCatalogItemAction(formData: FormData): Promise<void> {
  await requirePerm("inventory");
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!name) return;
  addCatalogItem(name, toCents(formData.get("price")), articleFields(formData));
  revalidatePath("/admin/parts");
  await actionRedirect("/admin/parts");
}

export async function deleteCatalogItemAction(formData: FormData): Promise<void> {
  await requirePerm("inventory");
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return;
  if (db.prepare("SELECT 1 FROM bike_costs WHERE part_id=? UNION ALL SELECT 1 FROM work_costs WHERE part_id=?").get(id,id)) redirect("/admin/parts?stockConflict=1");
  deleteCatalogItem(id);
  revalidatePath("/admin/parts");
  await actionRedirect("/admin/parts");
}

export async function updateCatalogItemAction(formData: FormData): Promise<void> {
  await requirePerm("inventory");
  const id = Number(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!Number.isFinite(id) || !name) return;
  const saved = db.transaction(() => {
    const current = db.prepare("SELECT stock_qty FROM parts_catalog WHERE id=?").get(id) as {stock_qty:number}|undefined;
    if (!current || (formData.has("previous_stock") && Number(formData.get("previous_stock")) !== current.stock_qty)) return false;
    updateCatalogItem(id, name, toCents(formData.get("price")), articleFields(formData));
    return true;
  }).immediate();
  if (!saved) redirect("/admin/parts?stockConflict=1");
  revalidatePath("/admin/parts");
  await actionRedirect("/admin/parts");
}
export async function receiveBikePartAction(data:FormData):Promise<void> {
  const {username} = await requirePerm("inventory");
  const bikeId = Number(data.get("bike_id"));
  const position = Number(data.get("position"));
  const job=Number(data.get("job_id")||0);
  if(!Number.isSafeInteger(job)||job<0)return;
  if (!Number.isSafeInteger(bikeId) || !Number.isSafeInteger(position) ||
      !receiveBikePart.immediate(bikeId,position,String(data.get("version")),username,job))
    redirect("/admin/parts?stockConflict=1");
  revalidatePath("/admin/parts");
  revalidatePath("/admin/bikes/"+bikeId+"/edit");
  if(job)revalidatePath("/admin/service/"+job);
  await actionRedirect("/admin/parts");
}
