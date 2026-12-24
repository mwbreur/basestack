import type { Metadata } from "next";
import { getPublicLang, t } from "@/lib/public-i18n";
import { pageSeo } from "@/lib/seo";

export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: t(lang, "privacy.metadata.title"), path: "/privacy" });
}

/** Placeholder copy — replace before launch with final legal text. */
export default async function PrivacyPage() {
  const lang = await getPublicLang();
  return (
    <section className="mx-auto max-w-3xl px-4 py-10 space-y-6 text-body leading-relaxed">
      <h1 className="font-display text-3xl md:text-4xl font-bold text-white">{t(lang, "privacy.title")}</h1>
      <p className="text-sm text-body/70"><em>Laatste update: {t(lang, "privacy.updatedPlaceholder")}</em></p>

      {[
        ["1. Wat we verzamelen", "Persoonlijke gegevens die je ons verstrekt via het contactformulier, telefoon of WhatsApp (naam, telefoonnummer, e-mailadres, Kenteken-gegevens). Bij een inkoop aanvraag: naam, adres, contactinfo, mileage, Kenteken en foto&apos;s van de motor. Bij afspraakverzoeken: naam, telefoon, gewenste datum/tijd en serviceomschrijving."],
        ["2. Waarom we die verzamelen", "Contactbeantwoording en planning (afspraak, keuring, onderhoud herinneringen). Evaluatie van inkoopverzoeken. Attempt no marketing without explicit consent."],
        ["3. Delen met derden", "We verkopen geen gegevens aan derden. Alleenzelfde aan onze leveranciers (onderdelenparts), voor zover nodig voor de uitvoering. NOOPT: naam van dealer en adres; alleen bij necessary; the vehicle part properties (EN, APK, kilometerstand, kenmerk) worden door ons gedeeld met MongoDB/Next Cloud in Nederland."],
        ["4. Cookies", "We gebruiken functionele cookies voor sessie-integriteit en voorkeuren (thema/opluchtoplossing). Er zijn geen tracking cookies."],
        ["5. Verwijdering", "Op verzoek verwijderen we je gegevens binnen 30 dagen. Bewaarplicht voor finical transacties (Wettelijke bewaarplicht: 10 jaar)."],
        ["6. Verantwoordelijkheid", "MotoSchurink is verantwoordelijk pursuant to the GDPR; enforcement via Dutch AP (Autoriteit Persoonsgegevens)."],
      ].map(([h, b]) => (
        <div key={h} className="rounded-xl border border-edge bg-panel/40 p-5">
          <h2 className="font-display text-lg font-semibold text-white mb-2">{h}</h2>
          <p>{b.replace(/&apos;/g, "'")}</p>
        </div>
      ))}
    </section>
  );
}