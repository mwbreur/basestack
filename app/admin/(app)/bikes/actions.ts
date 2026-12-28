"use server";

import { hasPerm } from "@/lib/permissions";
import { bikeOptionKeys } from "@/lib/bike-options";
import { setBikeOptions, type BikeCost, BikeCostError, replaceBikeCosts } from "@/lib/db";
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
  const make = String(formData.get("make") ?? "").trim();
  const model = String(formData.get("model") ?? "").trim();
  const year = Number(formData.get("year"));
  const price_eur = Number(String(formData.get("price_eur") ?? "").replace(/[^\d.,-]/g, "").replace(",", "."));
  const purchasePriceRaw = formData.get("purchase_price_eur");
  const purchasePrice = purchasePriceRaw === null ? null : String(purchasePriceRaw).trim().replace(",", ".");
  const purchaseEuros = purchasePrice === null || purchasePrice === "" ? null : Number(purchasePrice);
  if (purchaseEuros !== null && (!/^\d+(?:\.\d{1,2})?$/.test(purchasePrice!) || !Number.isFinite(purchaseEuros) || purchaseEuros < 0 || purchaseEuros > 5_000_000)) {
    return { error: t(lang, "bikes.purchasePriceRange") };
  }
  const costs: BikeCost[] = [];
  if (formData.has("costs_present")) {
    const descriptions = formData.getAll("cost_description");
    const amounts = formData.getAll("cost_amount");
    const ids = formData.getAll("cost_part_id");
    const sources = formData.getAll("cost_source");
    const quantities = formData.getAll("cost_qty");
    if (sources.length !== amounts.length || descriptions.length !== amounts.length || ids.length !== amounts.length || quantities.length !== amounts.length) return {error:t(lang,"bikes.invalidCost")};
    for (const [i, amount] of amounts.entries()) {
      const description = String(descriptions[i]).trim();
      const raw = String(amount).trim().replace(",", ".");
      const partId = ids[i] ? Number(ids[i]) : null;
      const qty = Number(quantities[i]);
      if (partId !== null && (!Number.isSafeInteger(partId) || partId < 1 || !description)) return {error:t(lang,"bikes.invalidCost")};
      if (!description && !raw && partId === null) continue;
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > 999999) return {error:t(lang,"bikes.invalidCost")};
      if (description.length > 160 || !/^\d+(?:\.\d{1,2})?$/.test(raw) || Number(raw) > 5000000)
        return {error:t(lang,"bikes.invalidCost")};
      if (sources[i] !== "supplier" && sources[i] !== "stock") return {error:t(lang,"bikes.invalidCost")};
      costs.push({description, partId, qty, cents:Math.round(Number(raw)*100), pending:sources[i] === "supplier" ? 1 : 0});
    }
  }
  const mileage = Number(formData.get("mileage") || 0);
  const engine_cc = Number(formData.get("engine_cc") || 0) || undefined;
  const power_kw = Number(formData.get("power_kw") || 0) || undefined;
  const status = String(formData.get("status") ?? "available") as "available" | "reserved" | "sold";
  const description = String(formData.get("description") ?? "").trim().slice(0, 4000);
  const frame_number = String(formData.get("frame_number") ?? "").trim().slice(0, 100);
  const kenteken = String(formData.get("kenteken") ?? "").trim().toUpperCase().slice(0, 20);

  if (!make || !model) return { error: t(lang, "bikes.makeModelRequired") };
  if (!Number.isFinite(year) || year < 1950 || year > 2100) return { error: t(lang, "bikes.yearRange") };
  if (!Number.isFinite(mileage) || mileage < 0 || mileage > 999_999) return { error: t(lang, "bikes.mileageRequired") };
  if (!Number.isFinite(price_eur) || price_eur < 50 || price_eur > 5_000_000) return { error: t(lang, "bikes.priceRange") };

  if (!id) {
    const existing = listBikes().find((b) => b.make.toLowerCase() === make.toLowerCase() && b.model.toLowerCase() === model.toLowerCase() && b.year === year);
    if (existing) return { error: `Een ${make} ${model} uit ${year} bestaat al — bewerk die in plaats van een nieuwe aan te maken.` };
  }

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
  if (photoFiles.length > 6) return { error: t(lang, "bikes.tooManyPhotos").replaceAll("{count}", String(photoFiles.length)) };
  const price_cents = Math.round(price_eur * 100);
  let bikeId: number;
  try {
    bikeId = db.transaction(() => {
      const savedId = upsertBike({
        id, make, model, year,
        price_cents, mileage,
        engine_cc: engine_cc ?? null, power_kw: power_kw ?? null,
        status, description, frame_number, kenteken,
        category_id: categoryId,
      });
      if (formData.has("costs_present")) {
        replaceBikeCosts(savedId, costs, username, hasPerm(role,"inventory"), String(formData.get("cost_version") ?? ""));
      }
      if (formData.has("options_present")) setBikeOptions(savedId,options);
      if (purchasePriceRaw !== null) setBikePurchasePrice(savedId, purchaseEuros === null ? null : Math.round(purchaseEuros * 100));
      for (const [key, value] of Object.entries(data)) setBikeFieldValue(savedId, key, value === "" ? null : value);
      return savedId;
    }).immediate();
    // Issue #42: optional English description override — blank input clears the override.
    const descriptionEn = String(formData.get("description_en") ?? "").trim().slice(0, 4000);
    setTranslation("bikes", bikeId, "description", "en", descriptionEn);
    for (const file of photoFiles) {
      try {
        const { relPath } = await saveUploadedFile(file, `bikes/${bikeId}`);
        addPhoto(bikeId, relPath);
      } catch { /* skip bad individual uploads but keep the bike */ }
    }
  } catch (e) {
    if (e instanceof BikeCostError) return {error:t(lang,"bikes."+e.message)};
    console.error("[bikes/save]", e instanceof Error ? e.message : String(e));
    return { error: t(lang, "bikes.saveFailed") };
  }
  revalidatePath("/admin/parts");
  if (!id) redirect(`/admin/bikes/${bikeId}/edit?saved=1`);
  revalidatePath("/admin/bikes");
  revalidatePath(`/admin/bikes/${bikeId}/edit`);
  revalidatePath(`/admin/bikes/${bikeId}`);
  revalidatePath("/motoren");
  return { ok: true };

}

/** Quick status switch from the inventory list. */
export async function setBikeStatusAction(formData: FormData) {
  const { username } = await requirePerm("vehicles");
  const lang = getAdminLang(username);
  const id = Number(formData.get("id"));
  const status = String(formData.get("status")) as "available" | "reserved" | "sold";
  if (!Number.isFinite(id)) return { error: t(lang, "bikes.invalidId") };
  if (!["available", "reserved", "sold"].includes(status)) return { error: t(lang, "bikes.invalidStatus") };

  try {
    setBikeStatus(id, status);
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren");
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
    db.prepare("UPDATE bikes SET price_cents = ? WHERE id = ?").run(Math.round(euros * 100), id);
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren");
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
    deleteBike.immediate(id, username, hasPerm(role,"inventory"));
    revalidatePath("/admin/parts");
    revalidatePath("/admin/bikes");
    revalidatePath("/motoren");

  } catch {
    return { error: t(lang, "bikes.deleteFailed") };
  }
  redirect("/admin/bikes?deleted=1");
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
      const { relPath } = await saveUploadedFile(file, `bikes/${bikeId}`);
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
    const row = db.prepare("SELECT hidden FROM bikes WHERE id = ?").get(id) as { hidden: number } | undefined;
    if (!row) return { error: t(lang, "bikes.notFound") };
    setBikeHidden(id, !row.hidden);
    revalidatePath("/admin/bikes");
    revalidatePath("/");
    revalidatePath("/motoren");
    return { ok: true };
  } catch {
    return { error: t(lang, "bikes.hideFailed") };
  }
}
