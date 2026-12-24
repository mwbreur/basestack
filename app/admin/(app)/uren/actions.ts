"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { setSetting } from "@/lib/db";

const DAY_KEYS = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const;

/** Save per-day opening hours (free text, e.g. "09:00 – 17:30" or "gesloten"). */
export async function saveHours(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const times = DAY_KEYS.map((k) => String(formData.get(k) ?? "").trim().slice(0, 40));
  if (times.some((t) => !t)) return; // ignore partial submissions
  setSetting("hours", JSON.stringify(times));
  revalidatePath("/", "layout");
}
