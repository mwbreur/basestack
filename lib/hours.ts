import { getSetting } from "@/lib/db";

/** Opening hours, editable per day via /admin/uren (stored in the settings table).
 *  Values are free text per day ("09:00 – 17:30" or "gesloten"); rows that parse as a
 *  time range also feed the live NU GEOPEND/GESLOTEN pill. */

const DAY_LABELS = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"] as const;
/** defaults, index 0 = maandag … 6 = zondag (fictional but consistent with the old ma–vr/za/zo data) */
const DEFAULT_TIMES: string[] = [
  "09:00 – 17:30", // maandag
  "09:00 – 17:30", // dinsdag
  "09:00 – 17:30", // woensdag
  "09:00 – 17:30", // donderdag
  "09:00 – 17:30", // vrijdag
  "10:00 – 16:00", // zaterdag
  "gesloten",      // zondag
];

export interface HoursRow { label: string; time: string }

/** One row per day, merged with any admin overrides. */
export function getHours(): HoursRow[] {
  let stored: string[] | null = null;
  try {
    const raw = getSetting("hours");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 7 && parsed.every((t) => typeof t === "string")) stored = parsed;
    }
  } catch { /* corrupted setting → fall back to defaults */ }
  return DAY_LABELS.map((label, i) => ({ label, time: stored?.[i] ?? DEFAULT_TIMES[i] }));
}

/** Raw per-day override strings (for the admin form), falling back to defaults. */
export function getHoursRaw(): string[] {
  let stored: string[] | null = null;
  try {
    const raw = getSetting("hours");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 7 && parsed.every((t) => typeof t === "string")) stored = parsed;
    }
  } catch { /* ignore */ }
  return DEFAULT_TIMES.map((d, i) => stored?.[i] ?? d);
}

/** Parse day rows like "09:00 – 17:30" into open/close pairs for the OpenStatus pill. */
export function getSchedule(): { days: number[]; open: string; close: string }[] {
  const entries: { days: number[]; open: string; close: string }[] = [];
  // group consecutive days with identical ranges, matching the shape OpenStatus expects
  let i = 0;
  while (i < 7) {
    const m = getHours()[i]?.time.match(/^(\d{1,2}:\d{2})\s*(?:–|-|tot)\s*(\d{1,2}:\d{2})$/);
    if (!m) { i++; continue; }
    const range = { open: m[1].padStart(5, "0"), close: m[2].padStart(5, "0") };
    const days = [i];
    let j = i + 1;
    while (j < 7) {
      const m2 = getHours()[j]?.time.match(/^(\d{1,2}:\d{2})\s*(?:–|-|tot)\s*(\d{1,2}:\d{2})$/);
      if (m2 && m2[1] === range.open && m2[2] === range.close) { days.push(j); j++; } else break;
    }
    entries.push({ days, ...range });
    i = j;
  }
  return entries;
}
