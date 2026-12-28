import Link from "next/link";
import type { BikeRow } from "@/lib/db";
import { t, type PublicLang } from "@/lib/public-i18n";
import { currencyCode } from "@/lib/format";

const LOCALE_TAG: Record<PublicLang, string> = { nl: "nl-NL", en: "en-GB" };

export const fmtPrice = (cents: number, lang: PublicLang = "nl") =>
  new Intl.NumberFormat(LOCALE_TAG[lang] ?? "nl-NL", { style: "currency", currency: currencyCode(), maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

export const fmtKm = (km: number, lang: PublicLang = "nl") => new Intl.NumberFormat(LOCALE_TAG[lang] ?? "nl-NL").format(km) + " km";

/** Colored dot + label for a bike status. */
export function StatusBadge({ status, lang = "nl" }: { status: BikeRow["status"]; lang?: PublicLang }) {
  const map = {
    available: ["bg-volt/15 text-emerald-400 border-emerald-500/30", t(lang, "bike.status.available")],
    reserved: ["bg-amber-500/15 text-amber-400 border-amber-500/30", t(lang, "bike.status.reserved")],
    sold: ["bg-red-500/15 text-red-400 border-red-500/30", t(lang, "bike.status.sold")],
  } as const;
  const [cls, label] = map[status];
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>{label}</span>;
}

/** Inventory card used on the home page and the /motoren grid. Server component. */
export function BikeCard({ bike, thumb, large = false, lang = "nl", showroom = false }: { bike: BikeRow; thumb?: string | null; large?: boolean; lang?: PublicLang; showroom?: boolean }) {
  if (showroom) return (
    <Link href={`/motoren/${bike.slug}`} className="showroom-bike-card group">
      <div className="showroom-bike-photo">
        {thumb ? <img src={thumb} alt={`${bike.make} ${bike.model}`} loading="lazy" className="h-full w-full object-cover" /> :
          <div className="flex h-full items-center justify-center text-sm text-body">{t(lang, "bike.photoPending")}</div>}
      </div>
      <div className="showroom-bike-info">
        <StatusBadge status={bike.status} lang={lang} />
        <div className="showroom-bike-title"><h3>{bike.make} {bike.model}</h3><span>{fmtPrice(bike.price_cents, lang)}</span></div>
        <p>{t(lang, "detail.year")} {bike.year} <span aria-hidden="true">·</span> {fmtKm(bike.mileage, lang)}</p>
      </div>
    </Link>
  );
  return (
    <Link href={`/motoren/${bike.slug}`}
      className="group rounded-xl overflow-hidden border border-edge bg-panel hover:border-volt/60 transition-colors">
      <div className="aspect-[4/3] bg-edge/20 relative overflow-hidden">
        {thumb
          ? <img src={thumb} alt={`${bike.make} ${bike.model}`} loading="lazy"
              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
          : <div className={`h-full w-full bg-gradient-to-br from-panel to-ink flex items-center justify-center text-body/40 ${large ? 'text-base' : 'text-sm'}`}>{t(lang, "bike.photoPending")}</div>}
        <div className={large ? 'absolute top-2.5 left-2.5' : 'absolute top-2 left-2'}><StatusBadge status={bike.status} lang={lang} /></div>
      </div>
      <div className={large ? 'p-5' : 'p-4'}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className={`font-display font-semibold leading-tight ${large ? 'text-[1.35rem]' : 'text-lg'}`}>{bike.make} {bike.model}</h3>
          <span className={`text-volt font-display font-bold whitespace-nowrap ${large ? 'text-[1.15rem]' : ''}`}>{fmtPrice(bike.price_cents, lang)}</span>
        </div>
        <div className={`mt-1 text-body ${large ? 'text-base' : 'text-sm'}`}>{bike.year} · {fmtKm(bike.mileage, lang)}</div>
      </div>
    </Link>
  );
}
