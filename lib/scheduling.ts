import { db, getSetting } from "./db";
import { getHoursRaw } from "./hours";
import { available, hours, localTime } from "./slots.mjs";

export type Service = {
  name: string;
  minutes: number;
  buffer: number;
  question: string;
};
export type Schedule = {
  types: Service[];
  lead: number;
  days: number;
  capacity: number;
  exceptions: Record<string, string>;
};
export const states = ["aangevraagd", "bevestigd", "afgerond", "geannuleerd"];
export function schedule(): Schedule {
  const raw = getSetting("schedule");
  return raw
    ? JSON.parse(raw)
    : {
        types: [
          "Onderhoudsbeurt",
          "APK keuring",
          "Reparatie",
          "Custom build",
        ].map((name) => ({ name, minutes: 60, buffer: 0, question: "" })),
        lead: 60,
        days: 90,
        capacity: 1,
        exceptions: {},
      };
}
export function parseSchedule(data: FormData): Schedule | null {
  const values = (key: string) => data.getAll(key).map((v) => String(v).trim());
  const integer = (s: string, max: number, min = 1) =>
    /^\d+$/.test(s) && Number(s) >= min && Number(s) <= max;
  const [lead] = values("lead"),
    [days] = values("days"),
    [capacity] = values("capacity");
  if (
    !integer(lead, 525600, 0) ||
    !integer(days, 365) ||
    !integer(capacity, 100)
  )
    return null;
  const types: Service[] = [];
  const names = values("name"),
    minutes = values("minutes"),
    buffers = values("buffer"),
    questions = values("question");
  for (const [i, name] of names.entries()) {
    if (!name) continue;
    if (
      name.length > 80 ||
      types.some((t) => t.name.toLowerCase() === name.toLowerCase()) ||
      !integer(minutes[i], 1439) ||
      !integer(buffers[i], 1439, 0) ||
      +minutes[i] + +buffers[i] >= 1440 ||
      questions[i]?.length > 160
    )
      return null;
    types.push({
      name,
      minutes: +minutes[i],
      buffer: +buffers[i],
      question: questions[i] || "",
    });
  }
  if (!types.length || types.length > 50) return null;
  const exceptions: Record<string, string> = {};
  const ranges = values("range");
  for (const [i, date] of values("exception").entries()) {
    if (!date) continue;
    const range = ranges[i] || "gesloten";
    if (
      localTime(date + "T12:00") === null ||
      date in exceptions ||
      (range !== "gesloten" && !hours(range))
    )
      return null;
    exceptions[date] = range;
  }
  return { types, lead: +lead, days: +days, capacity: +capacity, exceptions };
}
export function slots(date: string, type: Service, config: Schedule) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return [];
  const rows = db
    .prepare(
      "SELECT preferred_date,reserved_minutes,state FROM appointments WHERE preferred_date BETWEEN ? AND ?",
    )
    .all(date, date + "T23:59:59");
  return available(date, type, config, getHoursRaw(), rows) as string[];
}
