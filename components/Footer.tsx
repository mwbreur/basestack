import Link from "next/link";
import { site } from "@/lib/site";
import { OpenStatus } from "@/components/OpenStatus";
import { NewsletterForm } from "@/components/NewsletterForm";
import { getHours, getSchedule } from "@/lib/hours";

/** Public-site footer: nav, contact, legal links. Server component. */
export async function Footer() {
  const hours = getHours();       // per-day rows, admin-editable via /admin/uren
  const schedule = getSchedule(); // parsed open/close pairs for the live pill
  return (
    <footer className="border-t border-edge bg-panel/40 mt-16">
      <div className="mx-auto max-w-6xl px-4 py-10 grid gap-8 md:grid-cols-3 text-sm">
        <div>
          <div className="font-display font-bold text-lg mb-2">{site.name}</div>
          <p className="text-body leading-relaxed">
            {site.address.street}<br />{site.address.zip} {site.address.city}<br />{site.address.country}
          </p>
          <p className="mt-2 text-body">
            <a className="hover:text-white" href={`tel:${site.phone.replace(/\s/g, "")}`}>{site.phone}</a><br />
            <a className="hover:text-white" href={`mailto:${site.email}`}>{site.email}</a>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.entries(site.socials) as [string, string][])
              .filter(([, url]) => url && url !== "#")
              .map(([name, url]) => (
                <a key={name} href={url} target="_blank" rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs rounded-full border border-edge bg-panel/60 text-body hover:text-white hover:border-volt/60 transition-colors">
                  {name === "youtube" ? "YouTube" : name.charAt(0).toUpperCase() + name.slice(1)}
                </a>
              ))}
          </div>
        </div>
        <div>
          <div className="font-display font-bold text-white mb-2">Navigatie</div>
          <div className="grid grid-cols-2 gap-1 text-body">
            <Link className="hover:text-volt" href="/motoren">Motoren te koop</Link>
            <Link className="hover:text-volt" href="/inkoop">Inkoop</Link>
            <Link className="hover:text-volt" href="/onderhoud">Onderhoud</Link>
            <Link className="hover:text-volt" href="/over">Over Motoschurink</Link>
            <Link className="hover:text-volt" href="/contact">Contact</Link>
          </div>
        </div>
        <div>
          <div className="font-display font-bold text-white mb-2">Openingstijden</div>
          <div className="mb-2"><OpenStatus schedule={schedule} /></div>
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
          <div className="font-display font-bold text-white text-sm mb-2">Nieuwsbrief</div>
          <p className="text-xs text-body mb-2">Ontvang updates over nieuwe motoren in voorraad — spamvrij, uitschrijven kan altijd.</p>
          <NewsletterForm />
        </div>
      </div>
      <div className="border-t border-edge/60 py-4 text-center text-xs text-body/70">
        © {new Date().getFullYear()} {site.name} ·{" "}
        <Link href="/privacy" className="hover:text-volt">Privacyverklaring</Link> ·{" "}
        <Link href="/voorwaarden" className="hover:text-volt">Algemene voorwaarden</Link>
      </div>
    </footer>
  );
}