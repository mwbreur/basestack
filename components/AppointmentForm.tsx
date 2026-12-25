"use client";
import { useEffect, useState } from "react";
import { getSlots, submitAppointment } from "@/app/(public)/contact/actions";
import type { Service } from "@/lib/scheduling";
import { inputCls } from "@/lib/ui"; // issue #69: single source of primitives
export function AppointmentForm({
  types,
  min,
  max,
}: {
  types: Service[];
  min: string;
  max: string;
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
            setError("Ophalen mislukt. Kies opnieuw een datum.");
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
        <strong>Aanvraag ontvangen</strong>
        <p>{done} (Amsterdam)</p>De werkplaats moet je afspraak nog bevestigen.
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
              service +
                " · " +
                date.split("-").reverse().join("-") +
                " om " +
                data.get("time"),
            );
          else {
            setError(result.error || "Controleer je gegevens.");
            reload((i) => i + 1);
          }
        } catch {
          setError("Geen verbinding. Probeer opnieuw.");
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
          Naam *
          <input
            className={"block mt-1 " + inputCls}
            name="name"
            required
            maxLength={150}
            autoComplete="name"
          />
        </label>
        <label>
          Telefoon *
          <input
            className={"block mt-1 " + inputCls}
            name="phone"
            required
            type="tel"
            autoComplete="tel"
          />
        </label>
        <label className="sm:col-span-2">
          E-mail *
          <input
            className={"block mt-1 " + inputCls}
            name="email"
            type="email"
            required
            autoComplete="email"
          />
        </label>
        <label className="sm:col-span-2">
          Service *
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
          Datum *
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
          Tijd (Amsterdam) *
          <select
            className={"block mt-1 " + inputCls}
            required
            name="time"
            defaultValue=""
            key={service + date + refresh}
          >
            <option value="">
              {!date
                ? "Kies een datum"
                : !times
                  ? "Laden…"
                  : times.length
                    ? "Kies een tijd"
                    : "Geen plek"}
            </option>
            {times?.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Bericht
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
        {busy ? "Bezig…" : "Afspraak aanvragen →"}
      </button>
    </form>
  );
}
