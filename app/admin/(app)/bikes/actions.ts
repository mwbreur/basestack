"use server";

import {cleanName,makeKey,productionYear,yearMessage,photoError} from "@/lib/intake";
import {thumbUrl} from "@/lib/urls";
import {rememberMake} from "@/lib/registration";
import {preparePhoto} from "@/lib/uploads";
import {saveExpenses,budget} from "@/lib/costs";
import {km,lowerMessage} from "@/lib/mileage";
import {recordMileage,latest,MileageError} from "@/lib/odometer";
import { readRegistration,storeRegistration,RegistrationError,photoFolder,registration } from "@/lib/registration";
import { tr } from "@/lib/vehicle";
import { hasPerm } from "@/lib/permissions";
import { bikeOptionKeys } from "@/lib/bike-options";
import { setBikeOptions, BikeCostError } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import fs from "node:fs";
import { requirePerm } from "@/lib/auth";
import { upsertBike, setBikeStatus, deleteBike, addPhoto, removePhoto, reorderPhotos, listBikes, setBikeHidden, validateCategoryFieldValues, setBikeFieldValue, categoryFields, setTranslation, setBikePurchasePrice, db, getAdminLang } from "@/lib/db";
import { saveUploadedFile, resolveUpload } from "@/lib/uploads";
import { t } from "@/lib/admin-i18n";

export type ActionResult = { ok?: boolean; error?: string };

/** Create or update a bike (create when no id is present). Price in EURO cents internally. */
export async function saveBikeAction(formData: FormData) {
  const { username, role } = await requirePerm("vehicles");
  const lang = getAdminLang(username);

  const id = Number(formData.get("id") || 0) || undefined;
  // Issue #27: category is part of the bike record — the editor submits a hidden
  // select whose value reflects the visible category pills. Legacy rows may have an
  // empty or missing category_id; the backfill in lib/db.ts guarantees a default.
  const categoryIdRaw = formData.get("category_id");
  const categoryId = categoryIdRaw === null || categoryIdRaw === "" ? NaN : Number(categoryIdRaw);
  if (!Number.isFinite(categoryId)) return { error: t(lang, "bikes.categoryRequired") };
  const brand = cleanName(String(formData.get("make")??""));
  const model = String(formData.get("model") ?? "").trim();
  const year = productionYear(formData.get("year"));
  const price_eur = Number(String(formData.get("price_eur") ?? "").replace(/[^\d.,-]/g, "").replace(",", "."));
  const purchasePriceRaw = formData.get("purchase_price_eur");
  const purchasePrice = purchasePriceRaw === null ? null : String(purchasePriceRaw).trim().replace(",", ".");
  const purchaseEuros = purchasePrice === null || purchasePrice === "" ? null : Number(purchasePrice);
  if (purchaseEuros !== null && (!/^\d+(?:\.\d{1,2})?$/.test(purchasePrice!) || !Number.isFinite(purchaseEuros) || purchaseEuros < 0 || purchaseEuros > 5_000_000)) {
    return { error: t(lang, "bikes.purchasePriceRange") };
  }
  const reading=Number(formData.get("mileage")||0);
  const unit=String(formData.get("mileage_unit")||"km");
  const mileage=km(reading,unit);
  const engine_cc = Number(formData.get("engine_cc") || 0) || undefined;
  const power_kw = Number(formData.get("power_kw") || 0) || undefined;
  const status = String(formData.get("status") ?? "available") as "available" | "reserved" | "sold";
  const description = String(formData.get("description") ?? "").trim().slice(0, 4000);
  if (!makeKey(brand) || brand==="+" || brand.length>80 || !model) return { error: t(lang, "bikes.makeModelRequired") };
  if (year===null) return { error: yearMessage(lang) };
  if (!Number.isSafeInteger(reading) || reading < 0 || reading > 9999999) return { error: t(lang, "bikes.mileageRequired") };
  // Dynamic spec fields (issue #27): values are stored in bike_field_values for only the
  // fields that belong to the selected category. Inputs for other categories are not rendered,
  // so their keys never arrive — a switched category must not leave stale values behind.
  const options = new Set(formData.getAll("bike_option").map(String));
  for (const key of options) if (!bikeOptionKeys.has(key)) return {error:t(lang,"bikes.saveFailed")};

  const data: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (key.startsWith("cf_")) data[key.slice(3)] = String(value);
  const fieldErrors = validateCategoryFieldValues(categoryId, data);
  if (fieldErrors.length) return { error: fieldErrors.join("; ") };

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const problem=photoError(photoFiles,lang);
  if(problem)return {error:problem};
  const prepared:Awaited<ReturnType<typeof preparePhoto>>[]=[];
  for(const file of photoFiles){
    try{prepared.push(await preparePhoto(file))}
    catch{return {error:file.name+(lang==="en"?" — Unable to read this photo. Remove it or choose a smaller image (max. 40 MP).":" — Kan deze foto niet lezen. Verwijder deze of kies een kleinere foto (max. 40 MP).")}}
  }
  const written:string[]=[];
  const price_cents = Math.round(price_eur * 100);
  let bikeId: number;
  try {
    bikeId = db.transaction(() => {
      const reg=readRegistration(formData,id,role);
      const {frame_number,kenteken}=reg;
      if ((id && (reg.prior.owner==="company") !== (reg.r.owner==="company")) || !["available","reserved"].includes(status)) throw new RegistrationError("bad");
      if(reg.r.owner==="company" && (!Number.isFinite(price_eur)||price_eur<0||price_eur>5000000||(reg.publish && price_eur<50)))throw new BikeCostError("priceRange");
      const sales=reg.r.owner==="company";
      if(id&&Number(formData.get("last_event")??0)!==(latest(id)?.id??0))throw new RegistrationError("bad");
      const make=rememberMake(brand);
      const savedId = upsertBike({
        id, make, model, year,
        price_cents:sales?price_cents:(reg.old?.price_cents??0), mileage,
        engine_cc: engine_cc ?? null, power_kw: power_kw ?? null,
        status:reg.stock?status:(reg.old?.status??"available"), description, frame_number, kenteken,
        category_id: categoryId,
      });
      storeRegistration(savedId,reg,username);
      if(formData.get("mileage")!=="")recordMileage(savedId,null,reading,unit,formData,username,!id);
      if(sales && !formData.has("costs_present")&&formData.get("budget_version")!==budget(savedId).version)throw new BikeCostError("staleCosts");
      if (sales && formData.has("costs_present")) {
        if(!hasPerm(role,"inventory"))throw new BikeCostError("inventoryRequired");
        saveExpenses(savedId,0,formData,username);
      }
      if (formData.has("options_present")) setBikeOptions(savedId,options);
      if (sales && purchasePriceRaw !== null) setBikePurchasePrice(savedId, purchaseEuros === null ? null : Math.round(purchaseEuros * 100));
      for (const [key, value] of Object.entries(data)) setBikeFieldValue(savedId, key, value === "" ? null : value);
      const descriptionEn=String(formData.get("description_en")??"").trim().slice(0,4000);
      setTranslation("bikes",savedId,"description","en",descriptionEn);
      for(const write of prepared){
        const {relPath}=write(photoFolder(savedId));
        written.push(relPath);
        addPhoto(savedId,relPath);
      }
      return savedId;
    }).immediate();
  } catch (e) {
    for(const rel of written)for(const path of [rel,thumbUrl(rel)]){
      const full=resolveUpload(path);if(full)fs.rmSync(full,{force:true});
    }
    if(e instanceof MileageError)return {error:lowerMessage(lang)};
    if(e instanceof RegistrationError)return {error:tr(lang)(e.reason),match:e.match,open:tr(lang)("open")};
    if (e instanceof BikeCostError) return {error:t(lang,"bikes."+e.message)};
    console.error("[bikes/save]", e instanceof Error ? e.message : String(e));
    return { error: t(lang, "bikes.saveFailed") };
  }
  revalidatePath("/admin/parts");
  revalidatePath("/admin/workshop","layout");
  revalidatePath("/admin/customers","layout");
  revalidatePath("/");
  revalidatePath("/admin/bikes");
  revalidatePath(`/admin/bikes/${bikeId}/edit`);
  revalidatePath(`/admin/bikes/${bikeId}`);
  revalidatePath("/motoren","layout");
  revalidatePath("/sitemap.xml");
  if(registration(bikeId).purpose!=="stock") redirect("/admin/workshop/"+bikeId+"?saved=1");
  redirect("/admin/bikes/"+bikeId+"/edit?saved=1");

}

/** Quick status switch from the inventory list. */
export async function setBikeStatusAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const status = String(formData.get("status")) as "available" | "reserved" | "sold";
  if (!Number.isFinite(id)) return { error: t(lang, "bikes.invalidId") };
  if (!["available", "reserved"].includes(status)||!db.prepare("SELECT 1 FROM sales_stock WHERE id=?").get(id)) return { error: t(lang, "bikes.invalidStatus") };

  try {
    setBikeStatus(id, status);
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren","layout");
    revalidatePath("/sitemap.xml");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.statusFailed") };
  }
}

/** Inline price edit from the inventory list (euros input, decimal comma accepted). */
export async function setPriceAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const raw = String(formData.get("price_eur") ?? "").replace(/[^\d.,-]/g, "").replace(",", ".");
  const euros = Number(raw);
  if (!Number.isFinite(id)) return { error: t(lang, "bikes.invalidId") };
  if (!Number.isFinite(euros) || euros < 50 || euros > 5_000_000) return { error: t(lang, "bikes.priceRangeInput").replace("{max}", new Intl.NumberFormat(lang === "en" ? "en-US" : "nl-NL").format(5_000_000)) };

  try {
    db.prepare("UPDATE bikes SET price_cents = ? WHERE id IN (SELECT id FROM sales_stock WHERE id=?)").run(Math.round(euros * 100), id);
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren","layout");
    revalidatePath("/sitemap.xml");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.priceFailed") };
  }
}

/** Delete a bike (cascades photos). */
export async function deleteBikeAction(formData: FormData) {
  const { username, role } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: "Ongeldig id." };

  try {
    const {archiveBike}=await import("@/lib/registration");
    archiveBike.immediate(id,username,true);
    revalidatePath("/","layout");
    revalidatePath("/admin/parts");
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren");

  } catch {
    return { error: t(lang, "bikes.deleteFailed") };
  }
  redirect("/admin/workshop?view=archive");
}

/** Multi-photo upload for one bike (max 6 per call). */
export async function addBikePhotoAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const bikeId = Number(formData.get("bikeId"));
  if (!Number.isFinite(bikeId)) return { error: "Ongeldig bike id." };

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: t(lang, "bikes.noPhotoSelected") };
  if (files.length > 6) return { error: t(lang, "bikes.tooManyPhotos").replaceAll("{count}", String(files.length)) };

  try {
    for (const file of files.slice(0, 6)) {
      const { relPath } = await saveUploadedFile(file, photoFolder(bikeId));
      addPhoto(bikeId, relPath);
    }
    revalidatePath("/admin/bikes");
    revalidatePath(`/motoren`);
    return { ok: true };
  } catch (e) {
    console.error("[bikes/addPhoto]", e instanceof Error ? e.message : String(e));
    return { error: t(lang, "bikes.uploadFailed") };
  }
}

/** Remove a photo (row + file on disk when possible). */
export async function removeBikePhotoAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const bikeId = Number(formData.get("bikeId"));
  const photoId = Number(formData.get("photoId"));
  if (!Number.isFinite(bikeId) || !Number.isFinite(photoId)) return { error: t(lang, "bikes.invalidIds") };

  try {
    const row = db.prepare("SELECT path FROM bike_photos WHERE id = ? AND bike_id = ?").get(photoId, bikeId) as { path: string } | undefined;
    removePhoto(photoId);
    if (row) {
      const abs = resolveUpload(row.path);
      if (abs) { try { fs.unlinkSync(abs); } catch { /* file may already be gone */ } }
    }
    revalidatePath("/admin/bikes");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.deleteFailedPhoto") };
  }
}

/** Persist reordered photo ids (client drag/reorder). order = JSON array of photoIds. */
export async function reorderBikePhotosAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const bikeId = Number(formData.get("bikeId"));
  const rawOrder = String(formData.get("order") ?? "");
  if (!Number.isFinite(bikeId)) return { error: "Ongeldig bike id." };

  let order: number[];
  try {
    const parsed = JSON.parse(rawOrder);
    if (!Array.isArray(parsed) || parsed.some((n) => !Number.isInteger(n))) throw new Error("bad order");
    order = parsed as number[];
  } catch {
    return { error: t(lang, "bikes.invalidOrder") };
  }

  try {
    reorderPhotos(bikeId, order);
    revalidatePath("/admin/bikes");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.reorderFailed") };
  }
}

/** Toggle 'verbergen' — a hidden bike disappears from the public marquee and /motoren listing. */
export async function toggleBikeHiddenAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  if (!Number.isFinite(id)) return { error: "Ongeldig id." };
  try {
    const row = db.prepare("SELECT hidden FROM sales_stock WHERE id = ? AND (hidden=0 OR (price_cents>=5000 AND status<>'sold'))").get(id) as { hidden: number } | undefined;
    if (!row) return { error: t(lang, "bikes.notFound") };
    setBikeHidden(id, !row.hidden);
    revalidatePath("/admin/bikes");
    revalidatePath("/");
    revalidatePath("/motoren","layout");
    revalidatePath("/sitemap.xml");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.hideFailed") };
  }
}
