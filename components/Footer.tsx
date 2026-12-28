import Link from "next/link";
import { site } from "@/lib/site";
import { getSetting } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { resolveBrandingNow } from "@/lib/preview-branding";
import { OpenStatus } from "@/components/OpenStatus";
import { NewsletterForm } from "@/components/NewsletterForm";
import { getHours, getSchedule } from "@/lib/hours";
import { t, type PublicLang } from "@/lib/public-i18n";

/** Public-site footer: nav, contact, legal links. Server component. */
export async function Footer({ lang, disabledModules }: { lang: PublicLang; disabledModules?: readonly string[] }) {
  const hours = getHours();       // per-day rows, admin-editable via /admin/uren
  const schedule = getSchedule(); // parsed open/close pairs for the live pill
  const footerImg = (await resolveBrandingNow()).footer; // wizard-preview aware: draft footer pick rides the wizpreview cookie (owner request 2026-12-29)
  /** Issue #24 §5: entries whose admin module is off are hidden from the footer, not removed —
   *  /inkoop (and the other routes) keep working for direct visitors. */
  const linkVisible = (mod?: string) => !mod || !(disabledModules ?? []).includes(mod);
  return (
    <footer className="border-t border-edge bg-panel/40 mt-16">
      <div className="mx-auto max-w-6xl px-4 py-10 grid gap-8 md:grid-cols-3 text-sm">
        <div>
          {footerImg ? (
            <img src={mediaUrl(footerImg)} alt={site.name} className="h-12 w-auto rounded-lg object-contain border border-edge mb-2" />
          ) : null}
          <div className="font-display font-bold text-lg mb-2">{site.name}</div>
          <p className="text-body leading-relaxed">
            {site.address.street}<br />{site.address.zip} {site.address.city}<br />{site.address.country}
          </p>
          <p className="mt-2 text-body">
            <a className="hover:text-on-ink" href={`tel:${site.phone.replace(/\s/g, "")}`}>{site.phone}</a><br />
            <a className="hover:text-on-ink" href={`mailto:${site.email}`}>{site.email}</a>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.entries(site.socials) as [string, string][])
              .filter(([, url]) => url && url !== "#")
              .map(([name, url]) => (
                <a key={name} href={url} target="_blank" rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs rounded-full border border-edge bg-panel/60 text-body hover:text-on-ink hover:border-volt/60 transition-colors">
                  {name === "youtube" ? "YouTube" : name.charAt(0).toUpperCase() + name.slice(1)}
                </a>
              ))}
          </div>
        </div>
        <div>
          <div className="font-display font-bold text-on-ink mb-2">{t(lang, "footer.nav")}</div>
          <div className="grid grid-cols-2 gap-1 text-body">
            <Link className="hover:text-volt" href="/motoren">{t(lang, "footer.bikes")}</Link>
            {linkVisible("inkoop") && (
              <Link className="hover:text-volt" href="/inkoop">{t(lang, "footer.buy")}</Link>
            )}
            <Link className="hover:text-volt" href="/onderhoud">{t(lang, "footer.service")}</Link>
            <Link className="hover:text-volt" href="/over">{t(lang, "footer.about", { site: site.name })}</Link>
            <Link className="hover:text-volt" href="/contact">{t(lang, "footer.contact")}</Link>
          </div>
        </div>
        <div>
          <div className="font-display font-bold text-on-ink mb-2">{t(lang, "footer.hours")}</div>
          <div className="mb-2"><OpenStatus schedule={schedule} lang={lang} /></div>
          <table className="text-body w-full max-w-56">
            <tbody>
              {hours.map((h) => (
                <tr key={h.label}><td className="py-0.5 pr-4 capitalize">{h.label}</td><td className="text-right">{h.time}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-body/60">{site.kvk} · {site.btw}</p>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-8 -mt-2">
        <div className="rounded-xl border border-edge bg-panel/40 p-4">
          <div className="font-display font-bold text-on-ink text-sm mb-2">{t(lang, "footer.newsletter")}</div>
          <p className="text-xs text-body mb-2">{t(lang, "footer.newsletterBlurb")}</p>
          <NewsletterForm lang={lang} />
        </div>
      </div>
      <div className="border-t border-edge/60 py-4 text-center text-xs text-body/70">
        © {new Date().getFullYear()} {site.name} ·{" "}
        <Link href="/privacy" className="hover:text-volt">{t(lang, "footer.privacy")}</Link> ·{" "}
        <Link href="/voorwaarden" className="hover:text-volt">{t(lang, "footer.terms")}</Link>
      </div>
    </footer>
  );
}