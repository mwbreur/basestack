import Link from "next/link";
import { Temporal } from "@js-temporal/polyfill";
import { schedule } from "@/lib/scheduling";
import { zone } from "@/lib/slots.mjs";
import { saveSchedule } from "./actions";
import type { AppointmentRow } from "@/lib/db";
import { t } from "@/lib/admin-i18n";

export function Settings({ result, lang }: { result?: string; lang?: string }) {
  const config = schedule();
  return (
    <details open={!!result} className="rounded-xl border border-edge p-4">
      <summary className="cursor-pointer">{t(lang, "afspraken.plannerSettings")}</summary>
      {result && (
        <p role="status">
          {result === "ok"
            ? t(lang, "afspraken.resultSaved")
            : t(lang, "afspraken.resultError")}
        </p>
      )}
      <form
        action={saveSchedule}
        className="space-y-4 mt-4 [&_input]:block [&_input]:w-full [&_input]:rounded [&_input]:bg-panel [&_input]:border [&_input]:border-edge [&_input]:p-2"
      >
        <p>
          {t(lang, "afspraken.plannerIntro")}{" "}
          <Link href="/admin/uren" className="underline">
            {t(lang, "afspraken.hoursLink")}
          </Link>
          {t(lang, "afspraken.plannerIntroTail")}
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <label>
            {t(lang, "afspraken.capacityLabel")}
            <input
              name="capacity"
              type="number"
              min={1}
              max={100}
              required
              defaultValue={config.capacity}
            />
          </label>
          <label>
            {t(lang, "afspraken.leadLabel")}
            <input
              name="lead"
              type="number"
              min={0}
              max={525600}
              required
              defaultValue={config.lead}
            />
          </label>
          <label>
            {t(lang, "afspraken.daysLabel")}
            <input
              name="days"
              type="number"
              min={1}
              max={365}
              required
              defaultValue={config.days}
            />
          </label>
        </div>
        <h2>{t(lang, "afspraken.servicesHeading")}</h2>
        {[
          ...config.types,
          { name: "", minutes: 60, buffer: 0, question: "" },
        ].map((svc, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-4">
            <label>
              {t(lang, "afspraken.serviceName")}
              <input name="name" maxLength={80} defaultValue={svc.name} />
            </label>
            <label>
              {t(lang, "afspraken.minutesLabel")}
              <input
                name="minutes"
                type="number"
                min={1}
                max={1439}
                defaultValue={svc.minutes}
              />
            </label>
            <label>
              {t(lang, "afspraken.bufferLabel")}
              <input
                name="buffer"
                type="number"
                min={0}
                max={1439}
                defaultValue={svc.buffer}
              />
            </label>
            <label>
              {t(lang, "afspraken.questionLabel")}
              <input
                name="question"
                maxLength={160}
                defaultValue={svc.question}
              />
            </label>
          </div>
        ))}
        <h2>
          {t(lang, "afspraken.exceptionsHeading")}
        </h2>
        {[...Object.entries(config.exceptions), ["", ""]].map(([d, r], i) => (
          <div key={i} className="grid grid-cols-2 gap-3">
            <label>
              {t(lang, "afspraken.dateLabel")}
              <input name="exception" type="date" defaultValue={d} />
            </label>
            <label>
              {t(lang, "afspraken.hoursLabel")}
              <input
                name="range"
                placeholder={t(lang, "afspraken.hoursPlaceholder")}
                defaultValue={r}
              />
            </label>
          </div>
        ))}
        <button className="rounded bg-volt-action p-2">{t(lang, "afspraken.plannerSave")}</button>
      </form>
    </details>
  );
}
export function Week({ date, rows, lang }: { date: string; rows: AppointmentRow[]; lang?: string }) {
  let day = Temporal.Now.plainDateISO(zone);
  try {
    if (typeof date === "string" && date.length === 10)
      day = Temporal.PlainDate.from(date);
  } catch {}
  const start = day.subtract({ days: day.dayOfWeek - 1 });
  return (
    <section>
      <nav className="flex justify-between mb-3">
        <Link href={"?week=" + start.subtract({ days: 7 }).toString()}>
          {t(lang, "afspraken.prevWeek")}
        </Link>
        <Link href="/admin/afspraken">{t(lang, "afspraken.allAppointments")}</Link>
        <Link href={"?week=" + start.add({ days: 7 }).toString()}>
          {t(lang, "afspraken.nextWeek")}
        </Link>
      </nav>
      <div className="grid md:grid-cols-7 gap-1">
        {Array.from({ length: 7 }, (_, i) => {
          const d = start.add({ days: i });
          return (
            <div key={i} className="border border-edge rounded p-2">
              <strong>
                {d.toLocaleString("nl-NL", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
              </strong>
              {rows
                .filter((r) => r.preferred_date?.startsWith(d.toString()))
                .sort((a, b) =>
                  a.preferred_date.localeCompare(b.preferred_date),
                )
                .map((r) => (
                  <a
                    key={r.id}
                    className="block my-2 bg-panel text-sm break-words"
                    href={"#a" + r.id}
                  >
                    {r.preferred_date.slice(11, 16)} {r.name} ·{" "}
                    {r.state || t(lang, "afspraken.stateDefault")}
                  </a>
                ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
