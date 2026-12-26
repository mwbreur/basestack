"use client";
import { useEffect, useState } from "react";
import { getSlots, submitAppointment } from "@/app/(public)/contact/actions";
import type { Service } from "@/lib/scheduling";
import { inputCls } from "@/lib/ui"; // issue #69: single source of primitives
import { t, type PublicLang } from "@/lib/public-i18n";
export function AppointmentForm({
  types,
  min,
  max,
  lang,
}: {
  types: Service[];
  min: string;
  max: string;
  lang: PublicLang;
}) {
  const [service, setService] = useState(types[0].name);
  const type = types.find((t) => t.name === service) ?? types[0];
  const [date, setDate] = useState("");
  const [times, setTimes] = useState<string[] | null>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let active = true;
    setTimes(null);
    if (date && date >= min && date <= max)
      getSlots(date, service)
        .then((t) => {
          if (active) setTimes(t);
        })
        .catch(() => {
          if (active) {
            setTimes([]);
            setError(t(lang, "appt.loadError"));
          }
        });
    else setTimes([]);
    return () => {
      active = false;
    };
  }, [date, service, refresh, min, max]);
  if (done)
    return (
      <div role="status" className="rounded-xl border border-volt p-6">
        <strong>{t(lang, "appt.doneTitle")}</strong>
        <p>{done}</p>
        <p>{t(lang, "appt.doneNote")}</p>
      </div>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          const result = await submitAppointment(data);
          if (result.ok)
            setDone(
              t(lang, "appt.summary", {
                service,
                date: date.split("-").reverse().join("-"),
                time: String(data.get("time")),
              }),
            );
          else {
            setError(result.error || t(lang, "appt.checkData"));
            reload((i) => i + 1);
          }
        } catch {
          setError(t(lang, "appt.connectionError"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <label>
          {t(lang, "appt.name")}
          <input
            className={"block mt-1 " + inputCls}
            name="name"
            required
            maxLength={150}
            autoComplete="name"
          />
        </label>
        <label>
          {t(lang, "appt.phone")}
          <input
            className={"block mt-1 " + inputCls}
            name="phone"
            required
            type="tel"
            autoComplete="tel"
          />
        </label>
        <label className="sm:col-span-2">
          {t(lang, "appt.email")}
          <input
            className={"block mt-1 " + inputCls}
            name="email"
            type="email"
            required
            autoComplete="email"
          />
        </label>
        <label className="sm:col-span-2">
          {t(lang, "appt.serviceLabel")}
          <select
            className={"block mt-1 " + inputCls}
            name="service"
            value={service}
            onChange={(e) => {
              setService(e.target.value);
              setTimes(null);
            }}
          >
            {types.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name} · {t.minutes} min
              </option>
            ))}
          </select>
        </label>
        {type.question && (
          <label className="sm:col-span-2">
            {type.question} *
            <input type="hidden" name="question" value={type.question} />
            <input
              key={service}
              name="answer"
              required
              maxLength={500}
              className={"block mt-1 " + inputCls}
            />
          </label>
        )}
        <label>
          {t(lang, "appt.date")}
          <input
            type="date"
            name="date"
            required
            min={min}
            max={max}
            value={date}
            className={"block mt-1 " + inputCls}
            onChange={(e) => {
              setDate(e.target.value);
              setTimes(null);
            }}
          />
        </label>
        <label>
          {t(lang, "appt.time")}
          <select
            className={"block mt-1 " + inputCls}
            required
            name="time"
            defaultValue=""
            key={service + date + refresh}
          >
            <option value="">
              {!date
                ? t(lang, "appt.pickDate")
                : !times
                  ? t(lang, "appt.loading")
                  : times.length
                    ? t(lang, "appt.pickTime")
                    : t(lang, "appt.noSlots")}
            </option>
            {times?.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          {t(lang, "appt.message")}
          <textarea className={"block mt-1 " + inputCls} name="message" maxLength={2000} />
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <button
        disabled={busy || !times?.length}
        className="rounded-xl bg-volt-action px-6 py-3 font-semibold disabled:opacity-50"
      >
        {busy ? t(lang, "appt.busy") : t(lang, "appt.submit")}
      </button>
    </form>
  );
}
