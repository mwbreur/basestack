import {schedule} from "@/lib/scheduling"
import {bounds} from "@/lib/slots.mjs"
import type { Metadata } from "next";
import { site, waLink } from "@/lib/site";
import { getHours } from "@/lib/hours";
import { AppointmentForm } from "@/components/AppointmentForm";

export const dynamic = "force-dynamic"; // live opening hours, never a build-time snapshot

export default function ContactPage() {
  const config = schedule();
  const hours = getHours(); // same source as /admin/uren (settings table via lib/hours)
  // computed per request — module-level constants would snapshot site.* at server start and ignore settings changes
  const addressDisplay = `${site.address.street}, ${site.address.zip} ${site.address.city} (${site.address.country})`;
  const CONTACT_CARDS = [
    { label: "Telefoon", value: site.phone, href: `tel:${site.phone.replace(/\s/g, "")}` },
    { label: "WhatsApp", value: "Stuur een appje", href: waLink("Contact via de website — graag callback.") },
    { label: "E-mail", value: site.email, href: `mailto:${site.email}` },
    { label: "Adres", value: addressDisplay, href: `https://maps.google.com/?q=${encodeURIComponent(addressDisplay)}` },
  ];
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">Contact & <span className="text-volt">afspraak</span></h1>
      <p className="text-body mb-8 max-w-2xl">
        Stuur een appje, bel ons of mail — we reageren binnen 24 uur. Voor directere WhatsApp:{" "}
        <a className="text-volt hover:underline whitespace-nowrap" href={waLink("Zij in contact via hun website.")}>{site.phone} →</a>
      </p>

      <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        {/* Info cards */}
        <div className="space-y-3">
          {CONTACT_CARDS.map((c) => (
            <a key={c.label} href={c.href}
              className="block rounded-xl border border-edge bg-panel p-5 hover:border-volt/60 transition-colors">
              <div className="text-xs uppercase tracking-widest text-volt font-semibold">{c.label}</div>
              <div className="mt-1 text-white font-medium">{c.value}</div>
            </a>
          ))}
          {hours.map((h) => (
            <div key={h.label} className="rounded-xl border border-edge/60 px-5 py-3 text-sm text-body">
              <span className="text-white font-medium capitalize">{h.label}: {h.time}</span>
            </div>
          ))}
        </div>

        {/* Booking form */}
        <div className="rounded-xl border border-edge bg-panel/40 p-6">
          <h2 className="font-display text-xl font-bold mb-4">Boek een afspraak</h2>
          <AppointmentForm types={config.types} {...bounds(config.days)} />
        </div>
      </div>
    </section>
  );
}