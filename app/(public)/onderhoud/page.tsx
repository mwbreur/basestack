import Link from "next/link";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic"; // contact details are edited live in admin

const SERVICES = [
  { t: "APK & Routine onderhoud", d: "Keuring, distributie, remmen, vering — volledig conform fabrieksspecificaties." },
  { t: "Bandenservice", d: "Montage, balanceren en afstellen, ook voor custom maten." },
  { t: "Diagnose & Elektra", d: "FO-readout, storingsanalyse en reparatie aan bedrading — inclusief ECU-uitlezing." },
  { t: "Maatwerk", d: "Van uitlaatsystemen tot complete builds — custom works, bespoke tunes." },
  { t: "Sloop & Inkoop", d: "Directe uitkoping voor nieuwe onderdelen — of een complete projectbike." },
];

export default function OnderhoudPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">Onderhoud & <span className="text-volt">Reparatie</span></h1>
      <p className="text-body mb-8 max-w-2xl">
        Van routine APK tot complete motorbuilds — bij MotoSchurink draait alles om jouw machine met de standaard fabrieksnauwkeurigheid in ons eigen workshop.
        Take your bike to the workshop and everything comes back to factory spec.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {SERVICES.map((s) => (
          <div key={s.t} className="rounded-xl border border-edge bg-panel p-5">
            <h3 className="font-display font-semibold text-lg">{s.t}</h3>
            <p className="mt-1 text-sm text-body">{s.d}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 rounded-xl border border-volt/30 bg-volt/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-display font-bold text-lg">Boek een afspraak?</div>
          <p className="text-sm text-body">Stuur een bericht via WhatsApp — we plannen binnen 24 uur.</p>
        </div>
        <Link href="/contact" className="px-5 py-3 rounded-lg bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          Contact opnemen
        </Link>
      </div>

      {/* WhatsApp shortcut */}
      <p className="mt-4 text-center text-sm text-body">
        Of stuur direct een appje:{" "}
        <a className="text-volt hover:underline" href={`https://wa.me/${site.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent("Ik wil een afspraak voor onderhoud")}`}>
          WhatsApp {site.name} →
        </a>
      </p>
    </section>
  );
}