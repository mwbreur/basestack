import Link from "next/link";
import { listBikes, listInkoop, listAppointments, listAudit, listEnquiries } from "@/lib/db";
import { cardCls } from "@/lib/ui"; // Issue #24 §1 primitive — never re-declare locally (drift guard)
import { currentUser } from "@/lib/auth"; // Issue #77: live-role reads for permission-aware rendering
import { getUser } from "@/lib/db";
import { hasPerm, type Area } from "@/lib/permissions";

export const metadata = { title: "Dashboard — MotoSchurink admin" };

const CARDS: { href: string; label: string; desc: string; area: Area }[] = [
  // Issue #77: `area` drives permission-aware rendering — cards for areas the viewer's
  // live role cannot access are not rendered (and their data is never read below).
  { href: "/admin/bikes", label: "Motoren beheren", desc: "Voorraad, prijzen, foto's", area: "vehicles" },
  { href: "/admin/inkoop", label: "Inkoop verzoeken", desc: "Aanvragen van verkopers", area: "customers" },
  { href: "/admin/afspraken", label: "Afspraken", desc: "WhatsApp leads & boekingen", area: "appointments" },
  { href: "/admin/service", label: "Service & facturen", desc: "Reparaties, onderdelen, facturen", area: "jobs" },
  { href: "/admin/nieuws", label: "Nieuws", desc: "Berichten op de homepage", area: "settings" },
  { href: "/admin/voorwaarden", label: "Voorwaarden", desc: "Juridische tekst (footer & checkout)", area: "settings" },
  { href: "/admin/uren", label: "Openingstijden", desc: "Wijzig per dag, bv. bij vakantie", area: "settings" },
  { href: "/admin/settings", label: "Website instellingen", desc: "Contactinfo, socials, branding en kleuren", area: "settings" },
];

// Issue #24 §2 quick actions. Hrefs verified against the target pages: /admin/bikes/new is a
// real create form; afspraken (accepts result/week) and crm (accepts q/status) have no
// create-param — requests and customers arrive via the public forms — and /admin/inkoop/new
// does not exist (the inkoop section manages incoming requests), so those three deep-link
// to their section instead of a param that would be silently ignored.
const QUICK_ACTIONS: { href: string; label: string; area: Area }[] = [
  // Issue #65: labels describe the actual destination; issue #77: area-gated rendering.
  { href: "/admin/bikes/new", label: "Nieuwe motor aanmaken", area: "vehicles" },
  { href: "/admin/afspraken", label: "Afsprakenoverzicht", area: "appointments" },
  { href: "/admin/crm", label: "Klantenoverzicht (CRM)", area: "customers" },
  { href: "/admin/inkoop", label: "Inkoopverzoeken (inbox)", area: "customers" },
];

/** Relative time for the activity feed ("net", "x min geleden", …). Audit timestamps are seconds. */
const relTime = (sec: number): string => {
  const d = Math.max(0, Date.now() / 1000 - sec);
  if (d < 90) return "net";
  if (d < 3600) return `${Math.round(d / 60)} min geleden`;
  if (d < 86400) return `${Math.round(d / 3600)} uur geleden`;
  if (d < 604800) return `${Math.round(d / 86400)} dagen geleden`;
  return new Date(sec * 1000).toLocaleDateString("nl-NL");
};

export default async function AdminDashboard() {
  // Issue #77: permission-aware dashboard. Every role may open /admin (nav area null),
  // but data is filtered by the viewer's LIVE role: areas they cannot access are
  // neither read nor rendered (inkoop/enquiries need `customers`; audit needs owner/admin).
  const u = await currentUser();
  const role = getUser(u?.username ?? "")?.role;
  const canCustomers = hasPerm(role, "customers");
  const canAudit = role === "owner" || role === "admin";
  const [bikes, appts] = await Promise.all([
    Promise.resolve(listBikes()),
    Promise.resolve(listAppointments()),
  ]);
  const inkoop = canCustomers ? await listInkoop() : [];
  const open = inkoop.filter((r) => r.status === "nieuw").length;
  const upcoming = appts.filter((a) => a.preferred_date >= new Date().toISOString().slice(0, 10)).length;
  // Issue #24 §2: recent activity + pending enquiries (replaces the hardcoded 'Totaal views' placeholder).
  const audit = canAudit ? listAudit(8) : [];
  const pending = canCustomers ? listEnquiries({ status: "nieuw" }).length : 0;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Dashboard</h1>
        <p className="text-body text-sm mt-1">MotoSchurink beheerpaneel — everything right here.</p>
      </header>

      {/* Issue #24 §2: global quick actions — issue #77: area-gated per live role */}
      <div className="flex flex-wrap gap-3">
        {QUICK_ACTIONS.filter((a) => hasPerm(role, a.area)).map((a) => (
          <Link key={a.href} href={a.href}
            className="rounded-xl border border-edge bg-panel p-4 hover:border-volt/60 transition-colors group">
            <div className="font-display font-semibold text-sm group-hover:text-volt transition-colors">{a.label}</div>
          </Link>
        ))}
      </div>

      {/* quick stats — issue #65: flex-wrap adapts to the number of cards a role sees,
      so no role ever gets an empty grid cell; issue #77: customers-area stat is gated */}
      <div className="flex flex-wrap gap-3">
        <Stat label="Voorraad" value={String(bikes.filter((b) => b.status === "available").length)} />
        {canCustomers && <Stat label="Open inkoop" value={String(open)} accent={open > 0} />}
        <Stat label="Afspraken (7d)" value={String(upcoming)} />
      </div>

      {/* Issue #24 §2: pending enquiries — visible only when there are any */}
      {pending > 0 && (
        <Link href="/admin/crm" className={`${cardCls} block hover:border-volt/60 transition-colors group`}>
          <div className="font-display font-semibold group-hover:text-volt transition-colors">Openstaande aanvragen ({pending})</div>
          <div className="text-sm text-body mt-1">Nieuwe CRM-aanvragen wachten op behandeling — open de pijpline.</div>
        </Link>
      )}

      {/* cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.filter((c) => hasPerm(role, c.area)).map((c) => (
          <Link key={c.href} href={c.href}
            className="rounded-xl border border-edge bg-panel p-5 hover:border-volt/60 transition-colors group">
            <div className="font-display font-semibold group-hover:text-volt transition-colors">{c.label}</div>
            <div className="text-sm text-body mt-1">{c.desc}</div>
          </Link>
        ))}
      </div>

      {/* Issue #24 §2: recent activity — replaces the hardcoded 'Totaal views' placeholder */}
      {audit.length > 0 && (
        <section className={cardCls}>
          <div className="font-display font-semibold">Recente activiteit</div>
          <ul className="space-y-1.5">
            {audit.map((e) => (
              <li key={e.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{e.actor}: {e.action}{e.target ? ` · ${e.target}` : ""}</span>
                <span className="shrink-0 text-xs text-body/70">{relTime(e.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* phone shortcut */}
      <p className="text-xs text-body/60">
        Tip: voeg <code className="text-volt">.env.local</code> toe met SEED_USER / SEED_PASSWORD om de admin seed automatisch te configureeren.
      </p>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-edge bg-panel px-4 py-3">
      <div className={`text-2xl font-display font-bold ${accent ? "text-volt" : "text-white"}`}>{value}</div>
      <div className="text-[11px] uppercase tracking-wider text-body mt-0.5">{label}</div>
    </div>
  );
}