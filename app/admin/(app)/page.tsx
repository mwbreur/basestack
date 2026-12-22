import Link from "next/link";
import { listBikes, listInkoop, listAppointments } from "@/lib/db";

export const metadata = { title: "Dashboard — MotoSchurink admin" };

const CARDS = [
  { href: "/admin/bikes", label: "Motoren beheren", desc: "Voorraad, prijzen, foto's" },
  { href: "/admin/inkoop", label: "Inkoop verzoeken", desc: "Aanvragen van verkopers" },
  { href: "/admin/afspraken", label: "Afspraken", desc: "WhatsApp leads & boekingen" },
  { href: "/admin/service", label: "Service & facturen", desc: "Reparaties, onderdelen, facturen" },
  { href: "/admin/nieuws", label: "Nieuws", desc: "Berichten op de homepage" },
  { href: "/admin/voorwaarden", label: "Voorwaarden", desc: "Juridische tekst (footer & checkout)" },
  { href: "/admin/uren", label: "Openingstijden", desc: "Wijzig per dag, bv. bij vakantie" },
  { href: "/admin/settings", label: "Website instellingen", desc: "Contactinfo, socials, branding en kleuren" },
];

export default async function AdminDashboard() {
  const [bikes, inkoop, appts] = await Promise.all([
    Promise.resolve(listBikes()),
    Promise.resolve(listInkoop()),
    Promise.resolve(listAppointments()),
  ]);
  const open = inkoop.filter((r) => r.status === "nieuw").length;
  const upcoming = appts.filter((a) => a.preferred_date >= new Date().toISOString().slice(0, 10)).length;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Dashboard</h1>
        <p className="text-body text-sm mt-1">MotoSchurink beheerpaneel — everything right here.</p>
      </header>

      {/* quick stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Voorraad" value={String(bikes.filter((b) => b.status === "available").length)} />
        <Stat label="Open inkoop" value={String(open)} accent={open > 0} />
        <Stat label="Afspraken (7d)" value={String(upcoming)} />
        <Stat label="Totaal views" value="—" muted />
      </div>

      {/* cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((c) => (
          <Link key={c.href} href={c.href}
            className="rounded-xl border border-edge bg-panel p-5 hover:border-volt/60 transition-colors group">
            <div className="font-display font-semibold group-hover:text-volt transition-colors">{c.label}</div>
            <div className="text-sm text-body mt-1">{c.desc}</div>
          </Link>
        ))}
      </div>

      {/* phone shortcut */}
      <p className="text-xs text-body/60">
        Tip: voeg <code className="text-volt">.env.local</code> toe met SEED_USER / SEED_PASSWORD om de admin seed automatisch te configureeren.
      </p>
    </div>
  );
}

function Stat({ label, value, accent, muted }: { label: string; value: string; accent?: boolean; muted?: boolean }) {
  return (
    <div className="rounded-xl border border-edge bg-panel px-4 py-3">
      <div className={`text-2xl font-display font-bold ${accent ? "text-volt" : muted ? "text-body/50" : "text-white"}`}>{value}</div>
      <div className="text-[11px] uppercase tracking-wider text-body mt-0.5">{label}</div>
    </div>
  );
}