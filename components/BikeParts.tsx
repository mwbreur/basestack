import Link from "next/link";
import type { BikeRow } from "@/lib/db";

export const fmtPrice = (cents: number) =>
  new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(cents / 100);

export const fmtKm = (km: number) => new Intl.NumberFormat("nl-NL").format(km) + " km";

/** Colored dot + label for a bike status. */
export function StatusBadge({ status }: { status: BikeRow["status"] }) {
  const map = {
    available: ["BG-volt/15 text-emerald-400 border-emerald-500/30", "Beschikbaar"],
    reserved: ["bg-amber-500/15 text-amber-400 border-amber-500/30", "Gereserveerd"],
    sold: ["bg-red-500/15 text-red-400 border-red-500/30", "Verkocht"],
  } as const;
  const [cls, label] = map[status];
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>{label}</span>;
}

/** Inventory card used on the home page and the /motoren grid. Server component. */
export function BikeCard({ bike, thumb, large = false }: { bike: BikeRow; thumb?: string | null; large?: boolean }) {
  return (
    <Link href={`/motoren/${bike.slug}`}
      className="group rounded-xl overflow-hidden border border-edge bg-panel hover:border-volt/60 transition-colors">
      <div className="aspect-[4/3] bg-edge/20 relative overflow-hidden">
        {thumb
          ? <img src={thumb} alt={`${bike.make} ${bike.model}`} loading="lazy"
              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
          : <div className={`h-full w-full bg-gradient-to-br from-panel to-ink flex items-center justify-center text-body/40 ${large ? 'text-base' : 'text-sm'}`}>Foto volgt</div>}
        <div className={large ? 'absolute top-2.5 left-2.5' : 'absolute top-2 left-2'}><StatusBadge status={bike.status} /></div>
      </div>
      <div className={large ? 'p-5' : 'p-4'}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className={`font-display font-semibold leading-tight ${large ? 'text-[1.35rem]' : 'text-lg'}`}>{bike.make} {bike.model}</h3>
          <span className={`text-volt font-display font-bold whitespace-nowrap ${large ? 'text-[1.15rem]' : ''}`}>{fmtPrice(bike.price_cents)}</span>
        </div>
        <div className={`mt-1 text-body ${large ? 'text-base' : 'text-sm'}`}>{bike.year} · {fmtKm(bike.mileage)}</div>
      </div>
    </Link>
  );
}
