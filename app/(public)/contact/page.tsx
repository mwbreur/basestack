import {schedule} from "@/lib/scheduling"
import {bounds} from "@/lib/slots.mjs"
import type { Metadata } from "next";
import { site, waLink } from "@/lib/site";
import { getHours } from "@/lib/hours";
import { getSetting } from "@/lib/db";
import { AppointmentForm } from "@/components/AppointmentForm";
import { getPublicLang, t } from "@/lib/public-i18n";

export const dynamic = "force-dynamic"; // live opening hours, never a build-time snapshot

export default async function ContactPage() {
  const lang = await getPublicLang();
  const config = schedule();
  const hours = getHours(); // same source as /admin/uren (settings table via lib/hours)
  // Issue #24 §5: contact placeholders — a card only renders once the owner has configured the
  // underlying setting (same raw-read pattern as FloatingWhatsApp, which hides itself on the
  // placeholder number). Raw settings, not the lib/site fallbacks: unconfigured means hidden.
  const phone = (getSetting("contact_phone") ?? "").trim();
  const waDigits = site.whatsapp.replace(/\D/g, ""); // same validity rule as FloatingWhatsApp (8–15 digits)
  const addressDisplay = `${site.address.street}, ${site.address.zip} ${site.address.city} (${site.address.country})`;
  const CONTACT_CARDS = [
    ...(phone ? [{ label: t(lang, "contact.cardPhone"), value: phone, href: `tel:${phone.replace(/\s/g, "")}` }] : []),
    ...(waDigits.length >= 8 && waDigits.length <= 15
      ? [{ label: t(lang, "contact.cardWhatsapp"), value: t(lang, "contact.cardWhatsappValue"), href: waLink(t(lang, "contact.whatsappDefault")) }]
      : []),
    { label: t(lang, "contact.cardEmail"), value: site.email, href: `mailto:${site.email}` },
    { label: t(lang, "contact.cardAddress"), value: addressDisplay, href: `https://maps.google.com/?q=${encodeURIComponent(addressDisplay)}` },
  ];
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">{t(lang, "contact.titlePre")} <span className="text-volt">{t(lang, "contact.titleAccent")}</span></h1>
      <p className="text-body mb-8 max-w-2xl">
        {t(lang, "contact.intro")}{""}
        {/* Issue #24 §5: the quick-contact chip only appears once real contact info is configured */}
        {phone && waDigits.length >= 8 && waDigits.length <= 15 && (
          <a className="text-volt hover:underline whitespace-nowrap" href={waLink(t(lang, "contact.whatsappDefault"))}>{site.phone} →</a>
        )}
      </p>

      <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        {/* Info cards */}
        <div className="space-y-3">
          {CONTACT_CARDS.map((c) => (
            <a key={c.label} href={c.href}
              className="block rounded-xl border border-edge bg-panel p-5 hover:border-volt/60 transition-colors">
              <div className="text-xs uppercase tracking-widest text-volt font-semibold">{c.label}</div>
              <div className="mt-1 text-on-ink font-medium">{c.value}</div>
            </a>
          ))}
          {hours.map((h) => (
            <div key={h.label} className="rounded-xl border border-edge/60 px-5 py-3 text-sm text-body">
              <span className="text-on-ink font-medium capitalize">{h.label}: {h.time}</span>
            </div>
          ))}
        </div>

        {/* Booking form */}
        <div className="rounded-xl border border-edge bg-panel/40 p-6">
          <h2 className="font-display text-xl font-bold mb-4">{t(lang, "contact.bookHeading")}</h2>
          <AppointmentForm types={config.types} {...bounds(config.days)} lang={lang} />
        </div>
      </div>
    </section>
  );
}
/* Issue #38A: per-route SEO metadata (canonical + OG/Twitter) via lib/seo. */
import { pageSeo } from "@/lib/seo";
export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: `${t(lang, "contact.titlePre")} ${t(lang, "contact.titleAccent")}`, path: "/contact" });
}
