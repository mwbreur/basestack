"use server";
import { photoError } from "@/lib/intake";
import { MileageError } from "@/lib/odometer";
import { lowerMessage } from "@/lib/mileage";
import fs from "node:fs";
import { revalidatePath } from "next/cache";
import { actionRedirect } from "@/lib/actionRedirect";
import { requirePerm } from "@/lib/auth";
import { getAdminLang } from "@/lib/db";
import { saveOrder } from "@/lib/orders";
import { saveUploadedFile, resolveUpload } from "@/lib/uploads";
import { thumbUrl } from "@/lib/urls";
import { tr } from "@/lib/vehicle";

export async function orderAction(id: number, data: FormData) {
  const { username, role } = await requirePerm("jobs");
  const lang = getAdminLang(username);
  const photos: string[] = [];
  let job: number;
  let uploading = "";
  try {
    const files = data
      .getAll("intake_photos")
      .filter((f): f is File => f instanceof File && f.size > 0);
    const problem = photoError(files, lang);
    if (problem) return { error: problem };
    if (!Number.isSafeInteger(id) || id < 0) throw Error("bike");
    for (const file of files) {
      uploading = file.name;
      photos.push((await saveUploadedFile(file, "intake")).relPath);
    }
    uploading = "";
    job = saveOrder.immediate(id, data, photos, username, role);
  } catch (e) {
    for (const file of photos)
      for (const path of [file, thumbUrl(file)]) {
        const full = resolveUpload(path);
        if (full) fs.rmSync(full, { force: true });
      }
    const en = lang === "en";
    if (uploading)
      return {
        error:
          uploading +
          (en
            ? " — Cannot process this photo. Remove it or choose a smaller image (max. 40 MP)."
            : " — Foto niet verwerkt. Verwijder deze of kies een kleinere foto (max. 40 MP)."),
      };
    if (e instanceof MileageError && e.message === "lower")
      return { error: lowerMessage(lang) };
    const messages: Record<string, string[]> = {
      customer: [
        "Select an active customer or clear the selection.",
        "Kies een actieve klant of wis de selectie.",
      ],
      bike: [
        "Select an active motorcycle or clear the selection.",
        "Kies een actieve motor of wis de selectie.",
      ],
      "invalid number": [
        "Check the mileage and number of keys.",
        "Controleer de tellerstand en het aantal sleutels.",
      ],
      "missing reading": [
        "The original reading cannot be cleared.",
        "De oorspronkelijke tellerstand mag niet worden gewist.",
      ],
      permission: [
        "You cannot change this customer or motorcycle.",
        "Je mag deze klant of motor niet wijzigen.",
      ],
      locked: [
        "This order is locked. Check its linked motorcycle, costs and invoice.",
        "Deze werkorder is vergrendeld. Controleer de gekoppelde motor, kosten en factuur.",
      ],
      draft: [
        "The invoice draft locks the customer and motorcycle.",
        "Door de conceptfactuur staan klant en motor vast.",
      ],
      template: [
        "Select a template containing items or leave it blank.",
        "Kies een sjabloon met regels of laat het veld leeg.",
      ],
      revision: [
        "This order changed. Refresh and retry.",
        "De werkorder is gewijzigd. Vernieuw en probeer opnieuw.",
      ],
      unit: [
        "Check the distance unit and fuel level.",
        "Controleer de afstandseenheid en het brandstofniveau.",
      ],
      type: ["Choose the work order type.", "Kies het type werkorder."],
    };
    const message = messages[e instanceof Error ? e.message : ""];
    if (!message)
      console.error(
        "[work order save]",
        e instanceof Error ? e.name : "unknown",
      );
    return { error: message?.[en ? 0 : 1] ?? tr(lang)("error") };
  }
  revalidatePath("/", "layout");
  return actionRedirect("/admin/service/" + job);
}
