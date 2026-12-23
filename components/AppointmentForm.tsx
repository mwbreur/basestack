"use client";

import { useState } from "react";
import { submitAppointment } from "@/app/(public)/contact/actions";

const SERVICES = ["Onderhoudsbeurt", "APK keuring", "Reparatie", "Custom build"];

/** WhatsApp-style appointment request form: name, phone, preferred date/time, service. */
export function AppointmentForm() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [service, setService] = useState(SERVICES[0]);

  if (done) return (
    <div className="rounded-xl border border-volt/40 bg-volt/10 p-6 text-center">
      <div className="text-2xl mb-1 text-volt">✓</div>
      <p className="font-display font-bold">Aanvraag verstuurd!</p>
      <p className="text-sm text-body mt-1">We bevestigen binnen 24 uur via een appje.</p>
    </div>
  );

  return (
    <form
      action={async (formData: FormData) => {
        setBusy(true);
        const res = await submitAppointment(formData);
        setBusy(false);
        if (res?.ok) setDone(true);
        else alert(res?.error ?? "Er ging iets mis — probeer het opnieuw.");
      }}
      className="space-y-4">

      {/* honeypot (issue #9) — filled by bots, never visible to humans */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm text-body mb-1.5">Naam *</label>
          <input name="name" required autoComplete="name" placeholder="Voor- en achternaam"
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
        <div>
          <label className="block text-sm text-body mb-1.5">Telefoon *</label>
          <input name="phone" required inputMode="tel" placeholder="06-…"
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
      </div>

      <div>
        <label className="block text-sm text-body mb-1.5">E-mail *</label>
        <input name="email" type="email" required inputMode="email" placeholder="naam@voorbeeld.nl"
          className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm text-body mb-1.5">Datum voorstel *</label>
          <input name="date" type="date" required min={new Date().toISOString().slice(0, 10)}
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white [color-scheme:dark] focus:border-volt outline-none" />
        </div>
        <div>
          <label className="block text-sm text-body mb-1.5">Tijd voorstel *</label>
          <input name="time" type="time" required min="08:00" max="17:30" step={900}
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white [color-scheme:dark] focus:border-volt outline-none" />
        </div>
      </div>

      <div>
        <label className="block text-sm text-body mb-1.5">Service</label>
        <select value={service} onChange={(e) => setService(e.target.value)}
          className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white focus:border-volt outline-none [color-scheme:dark]">
          {SERVICES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-sm text-body mb-1.5">Bericht</label>
        <textarea name="message" rows={3} placeholder="Beschrijf kort wat er aan de hand is…"
          className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
      </div>

      <button type="submit" disabled={busy}
        className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors disabled:opacity-50">
        {busy ? "Versturen…" : "Versturen →"}
      </button>
    </form>
  );
}