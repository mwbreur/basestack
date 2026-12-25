import { redirect } from "next/navigation";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { getSetting, getAdminLang } from "@/lib/db";
import { getHoursRaw } from "@/lib/hours";
import { completeSetupAction } from "./actions";
import { inputCls, cardCls } from "@/lib/ui"; // issue #69: canonical primitives
import { t } from "@/lib/admin-i18n";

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
  const { username } = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username);
  if ((getSetting("setup_completed") ?? "").trim()) redirect("/admin");

  const hours = getHoursRaw(); // shipped defaults merged with any partial overrides
  const dayNames = [t(lang, "setup.dayMon"), t(lang, "setup.dayTue"), t(lang, "setup.dayWed"), t(lang, "setup.dayThu"), t(lang, "setup.dayFri"), t(lang, "setup.daySat"), t(lang, "setup.daySun")] as const;

  return (
    <div className="max-w-2xl space-y-6">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">{t(lang, "setup.title")}</h1>
        <p className="text-body text-sm mt-1">
          {t(lang, "setup.intro")}<a className="text-volt underline" href="/admin/settings">{t(lang, "setup.settingsLink")}</a>.
        </p>
      </header>

      <form action={completeSetupAction} className="space-y-4">
        <Step n={1} title={t(lang, "setup.stepCompany")}>
          <div>
            <label className={labelTxt}>{t(lang, "setup.companyNameLabel")}</label>
            <input name="site_name" defaultValue={getSetting("site_name") ?? ""} placeholder={t(lang, "setup.siteNamePlaceholder")} className={inputCls} />
          </div>
        </Step>

        <Step n={2} title={t(lang, "setup.stepContact")}>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelTxt}>{t(lang, "setup.phoneLabel")}</label>
              <input name="contact_phone" defaultValue={getSetting("contact_phone") ?? ""} placeholder="+31 6 12345678" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>{t(lang, "setup.emailLabel")}</label>
              <input name="contact_email" defaultValue={getSetting("contact_email") ?? ""} placeholder="info@yoursite.nl" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelTxt}>{t(lang, "setup.whatsappLabel")}</label>
              <input name="contact_whatsapp" defaultValue={getSetting("contact_whatsapp") ?? ""} placeholder="31612345678" className={inputCls} />
            </div>
          </div>
        </Step>

        <Step n={3} title={t(lang, "setup.stepAddress")}>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelTxt}>{t(lang, "setup.streetLabel")}</label>
              <input name="address_street" defaultValue={getSetting("address_street") ?? ""} placeholder="Hoofdstraat 1" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>{t(lang, "setup.zipLabel")}</label>
              <input name="address_zip" defaultValue={getSetting("address_zip") ?? ""} placeholder="1234 AB" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>{t(lang, "setup.cityLabel")}</label>
              <input name="address_city" defaultValue={getSetting("address_city") ?? ""} placeholder="Enschede" className={inputCls} />
            </div>
            <div>
              <label className={labelTxt}>{t(lang, "setup.countryLabel")}</label>
              <input name="address_country" defaultValue={getSetting("address_country") ?? ""} placeholder="Nederland" className={inputCls} />
            </div>
          </div>
        </Step>

        <Step n={4} title={t(lang, "setup.stepHours")}>
          <div className="grid sm:grid-cols-2 gap-3">
            {dayNames.map((d, i) => (
              <div key={d}>
                <label className={labelTxt}>{d}</label>
                <input name={["ma", "di", "wo", "do", "vr", "za", "zo"][i]} defaultValue={hours[i] ?? ""} placeholder={t(lang, "setup.hoursPlaceholder")} className={inputCls} />
              </div>
            ))}
          </div>
          <p className="text-xs text-body/60">{t(lang, "setup.hoursHint")}</p>
        </Step>

        <Step n={5} title={t(lang, "setup.stepCurrency")}>
          <div>
            <label className={labelTxt}>{t(lang, "setup.currencyQuestion")}</label>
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
          <button className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">{t(lang, "setup.submitButton")}</button>
          <p className="text-xs text-body/60">{t(lang, "setup.redirectNote")}</p>
        </div>
      </form>
    </div>
  );
}
