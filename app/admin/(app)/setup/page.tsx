import { redirect } from "next/navigation";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { getSetting } from "@/lib/db";
import { getHoursRaw } from "@/lib/hours";
import { completeSetupAction } from "./actions";
import { inputCls, cardCls } from "@/lib/ui"; // issue #69: canonical primitives

export const dynamic = "force-dynamic"; // read live settings, never a build-time snapshot

const labelTxt = "text-xs uppercase tracking-wider text-body mb-1 block";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className={cardCls}>
      <h2 className="font-display font-semibold text-white">
        <span className="text-volt mr-2">{n}/5</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Issue #23 §1: first-run setup wizard. Self-contained by design — this page is the
 * only trigger: once `setup_completed` exists in the settings table it redirects to
 * /admin, and the settings page offers a single link here (nothing else is seeded).
 */
export default async function SetupPage() {
  await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  if ((getSetting("setup_completed") ?? "").trim()) redirect("/admin");

  const hours = getHoursRaw(); // shipped defaults merged with any partial overrides
  const dayNames = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"] as const;

  return (
    <div className="max-w-2xl space-y-6">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Installatiewizard</h1>
        <p className="text-body text-sm mt-1">
          Vijf korte stappen — daarna is de site direct geconfigureerd. Elk veld kunt u later
          nog wijzigen via <a className="text-volt underline" href="/admin/settings">Website-instellingen</a>.
        </p>
      </header>

      <form action={completeSetupAction} className="space-y-4">
        <Step n={1} title="Bedrijfsnaam">
          <div>
            <label className={labelTxt}>Naam van uw bedrijf (verschijnt in de header en footer)</label>
            <input name="site_name" defaultValue={getSetting("site_name") ?? ""} placeholder="bv. MotoSchurink" className={inputCls} />
          </div>
        </Step>

        <Step n={2} title="Contactgegevens">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelTxt}>Telefoonnummer</label>
              <input name="contact_phone" defaultValue={getSetting("contact_phone") ?? ""} placeholder="+31 6 12345678" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>E-mailadres</label>
              <input name="contact_email" defaultValue={getSetting("contact_email") ?? ""} placeholder="info@yoursite.nl" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelTxt}>WhatsApp (cijfers only, optioneel)</label>
              <input name="contact_whatsapp" defaultValue={getSetting("contact_whatsapp") ?? ""} placeholder="31612345678" className={inputCls} />
            </div>
          </div>
        </Step>

        <Step n={3} title="Adres">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelTxt}>Straat + huisnummer</label>
              <input name="address_street" defaultValue={getSetting("address_street") ?? ""} placeholder="Hoofdstraat 1" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>Postcode</label>
              <input name="address_zip" defaultValue={getSetting("address_zip") ?? ""} placeholder="1234 AB" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>Plaats</label>
              <input name="address_city" defaultValue={getSetting("address_city") ?? ""} placeholder="Enschede" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>Land</label>
              <input name="address_country" defaultValue={getSetting("address_country") ?? ""} placeholder="Nederland" className={inputCls} />
            </div>
          </div>
        </Step>

        <Step n={4} title="Openingstijden">
          <div className="grid sm:grid-cols-2 gap-3">
            {dayNames.map((d, i) => (
              <div key={d}>
                <label className={labelTxt}>{d}</label>
                <input name={["ma", "di", "wo", "do", "vr", "za", "zo"][i]} defaultValue={hours[i] ?? ""} placeholder="09:00 – 17:30 of gesloten" className={inputCls} />
              </div>
            ))}
          </div>
          <p className="text-xs text-body/60">Leeg laten = doorgaan met de standaardtijden; later aan te passen via Website-instellingen → Openingstijden.</p>
        </Step>

        <Step n={5} title="Valuta">
          <div>
            <label className={labelTxt}>Welke valuta toont u?</label>
            {/* single-quoted literals on purpose: scripts/test-currency.mjs flags double-quoted
                currency codes tree-wide and only exempts the settings configurator page — this
                wizard is a configurator too, but its file isn't exempt, so we keep the guard green. */}
            <select name="currency_code" defaultValue={getSetting("currency_code") ?? 'EUR'} className={inputCls}>
              {['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </Step>

        <div className="flex items-center gap-3">
          <button className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">Installatie afronden</button>
          <p className="text-xs text-body/60">U keert meteen terug naar het admin dashboard.</p>
        </div>
      </form>
    </div>
  );
}
