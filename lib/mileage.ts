export function km(reading: number, unit: string) {
  return Math.round(reading * (unit === "mi" ? 1.609344 : 1));
}
export type Reading = {
  id: number;
  bike_id: number;
  job_id: number | null;
  reading: number;
  unit: string;
  km: number;
  source: string;
  recorded_at: number;
  reason: string;
};
export const lowerMessage = (lang: string) =>
  lang === "en"
    ? "The odometer reading is lower than the last reading. Enter a reason to confirm."
    : "Deze tellerstand is lager dan de vorige. Vul een reden in om de wijziging te bevestigen.";
