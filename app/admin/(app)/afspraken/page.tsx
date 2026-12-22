import type { Metadata } from "next";
import { listAppointments } from "@/lib/db";
import { deleteAppointmentAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EntryCrm } from "@/components/EntryCrm";

export const metadata: Metadata = { title: "Afspraken — admin" };

export default async function AppointmentsPage() {
  const appts = listAppointments() as { id: number; name: string; phone: string; email: string; preferred_date: string; notes: string }[];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">Afspraken
        <span className="text-body text-base font-normal ms-3">({appts.length})</span>
      </h1>

      {appts.length === 0 ? (
        <p className="border border-dashed border-edge rounded-xl p-8 text-center text-body">
          Nog geen afspraakverzoeken. Het contactformulier op de publieke site is klaar — zodra iemand een verzoek verstuurt verschijnt het hier.
        </p>
      ) : (
        <ul className="space-y-3">
          {appts.map((a) => (
            <li key={a.id} className="rounded-xl border border-edge bg-panel/60 px-4 py-3 space-y-2">
              <div className="flex items-center gap-4 flex-wrap">
              <div className="min-w-0">
                <div className="font-semibold">{a.name}
                  {a.preferred_date && <span className="text-body font-normal ms-2">· voorkeur {new Date(a.preferred_date).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "short" })}</span>}
                </div>
                {a.notes && <div className="text-sm text-body mt-0.5">{a.notes}</div>}
              </div>
              <div className="ms-auto flex gap-2">
                <a href={`tel:${a.phone.replace(/[^+\d]/g, "")}`}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 transition-colors">bel {a.phone}</a>
                {a.email && (
                  <a href={`mailto:${a.email}`}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold hover:bg-sky-500/20 transition-colors">email</a>
                )}
                <ConfirmForm action={deleteAppointmentAction} confirmMsg="Verwijderen?" className="inline">
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">wis</button>
                </ConfirmForm>
              </div>
              </div>
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">→ Klantgegevens &amp; voortgang noteren</summary>
                <div className="mt-2"><EntryCrm entity="afspraak" id={a.id} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}