import Database from "better-sqlite3";
import { localTime, zone } from "../lib/slots.mjs";
import { pathToFileURL } from "node:url";

export async function deliver(db, send, now = Date.now(), hours = 24) {
  const rows = db
    .prepare(
      "SELECT id, email, service, preferred_date, confirmation_sent, reminder_sent FROM appointments WHERE state='bevestigd' AND service IS NOT NULL AND reminder_sent IS NULL",
    )
    .all();
  for (const row of rows) {
    const start = localTime(row.preferred_date);
    if (!start || start <= now) continue;
    const reminder = !!row.confirmation_sent;
    if (reminder && (!hours || start - now > hours * 3600000)) continue;
    const event = reminder ? "reminder" : "confirmation";
    const key = "appointment-" + row.id + "-" + event;
    const close = start - now <= hours * 3600000;
    try {
      await send(
        {
          event,
          to: row.email,
          service: row.service,
          time: row.preferred_date,
          timeZone: zone,
        },
        key,
      );
      // A confirmation within the reminder window replaces that reminder.
      db.prepare(
        "UPDATE appointments SET confirmation_sent=1, reminder_sent=? WHERE id=? AND state='bevestigd'",
      ).run(reminder || close ? 1 : null, row.id);
    } catch {
      console.error("Delivery failed", key);
      process.exitCode = 1;
    }
  }
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url &&
  process.env.APPOINTMENT_MAIL_URL
) {
  const url = new URL(process.env.APPOINTMENT_MAIL_URL);
  const hours = Number(process.env.APPOINTMENT_REMINDER_HOURS ?? 24);
  if (url.protocol !== "https:" || !Number.isFinite(hours) || hours < 0)
    throw Error("Invalid appointment mail configuration");
  const db = new Database("data/motoschurink.db", { fileMustExist: true });
  await deliver(
    db,
    async (payload, key) => {
      const headers = {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      };
      if (process.env.APPOINTMENT_MAIL_TOKEN)
        headers.Authorization = "Bearer " + process.env.APPOINTMENT_MAIL_TOKEN;
      const result = await fetch(url, {
        headers,
        method: "POST",
        body: JSON.stringify(payload),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (!result.ok) throw Error("Provider rejected request");
    },
    Date.now(),
    hours,
  );
  db.close();
}
