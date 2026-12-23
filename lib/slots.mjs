import { Temporal } from "@js-temporal/polyfill";
export const zone = "Europe/Amsterdam";
export function bounds(days, now = Date.now()) {
  const today = Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(zone)
    .toPlainDate();
  return { min: today.toString(), max: today.add({ days }).toString() };
}
export function localTime(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  try {
    return Temporal.PlainDateTime.from(value).toZonedDateTime(zone, {
      disambiguation: "reject",
    }).epochMilliseconds;
  } catch {
    return null;
  }
}
export function hours(value) {
  const match =
    /^([01]?\d|2[0-3]):([0-5]\d)\s*(?:–|-|tot)\s*([01]?\d|2[0-3]):([0-5]\d)$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, h, m, H, M] = match.map(Number);
  return h * 60 + m < H * 60 + M ? [h * 60 + m, H * 60 + M] : null;
}
const clock = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
// Peak simultaneous occupancy, with departures before arrivals at equal times.
export function fits(start, end, occupied, capacity) {
  const events = [];
  for (const [a, b] of occupied) {
    if (a >= end || b <= start) continue;
    events.push([Math.max(a, start), 1], [b, -1]);
  }
  let count = 0;
  return events
    .sort(([a, x], [b, y]) => a - b || x - y)
    .every(([, delta]) => (count += delta) < capacity);
}
export function available(date, type, config, week, rows, now = Date.now()) {
  const { min, max } = bounds(config.days, now);
  if (!type || date < min || date > max || localTime(date + "T12:00") === null)
    return [];
  const day = Temporal.PlainDate.from(date);
  const range = hours(config.exceptions[date] ?? week[day.dayOfWeek - 1]);
  if (!range) return [];
  const [open, close] = range;
  const occupied = [];
  for (const row of rows) {
    if (row.state === "geannuleerd") continue;
    const start = localTime(row.preferred_date);
    if (start !== null)
      occupied.push([
        start,
        start + 60000 * Number(row.reserved_minutes || 60),
      ]);
  }
  const slots = [];
  const length = type.minutes + type.buffer;
  for (let i = Math.ceil(open / 15) * 15; i + length <= close; i += 15) {
    const time = clock(i);
    const start = localTime(date + "T" + time);
    if (start === null || start < now + config.lead * 60000) continue;
    const end = start + length * 60000;
    // Exclude slots crossing an offset change or ending at an ambiguous time.
    if (end !== localTime(date + "T" + clock(i + length))) continue;
    if (fits(start, end, occupied, config.capacity)) slots.push(time);
  }
  return slots;
}
