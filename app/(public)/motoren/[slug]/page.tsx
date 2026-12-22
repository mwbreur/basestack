import { notFound } from "next/navigation";
import type { BikeRow } from "@/lib/db";
import { listBikes, bikePhotos } from "@/lib/db";
import { site } from "@/lib/site";
import { whatsappUrl } from "@/lib/site";
import { mediaUrl } from "@/lib/urls";

import { StatusBadge, fmtPrice, fmtKm } from "@/components/BikeParts";

/* Not exported for prerendering — inventory is dynamic. */
export const dynamic = "force-dynamic";

export default async function BikeDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bike = listBikes().find((b) => b.slug === slug);
  if (!bike) notFound();

  const photos = bikePhotos(bike.id);
  const spec = (label: string, value: string | number | null) =>
    value != null && value !== "" ? (
      <div className="bg-panel border border-edge rounded-xl px-4 py-3">
        <dt className="text-xs text-body/70 uppercase tracking-wide">{label}</dt>
        <dd className="mt-0.5 font-display font-semibold text-white">{value}</dd>
      </div>
    ) : null;

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 md:grid md:grid-cols-5 md:gap-10">
      {/* All photos shown at once (grid) instead of a flipping carousel */}
      <div className="md:col-span-3">
        {photos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {photos.map((p, i) => (
              <a key={p.id} href={mediaUrl(p.path)} target="_blank" rel="noreferrer"
                className="block rounded-xl overflow-hidden border border-edge hover:border-volt/60 transition-colors">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(p.path)} alt={`${bike.make} ${bike.model} — foto ${i + 1}`} loading={i === 0 ? "eager" : "lazy"}
                  className="w-full aspect-[4/3] object-cover bg-panel hover:opacity-90 transition-opacity" />
              </a>
            ))}
          </div>
        ) : (
          <div className="aspect-[4/3] rounded-xl bg-panel border border-edge flex items-center justify-center text-body/50"> Geen foto&apos;s beschikbaar</div>
        )}
      </div>

      <div className="md:col-span-2 mt-6 md:mt-0">
        <div className="flex items-start justify-between gap-4">
          <h1 className="font-display text-3xl font-bold leading-tight">{bike.make} {bike.model}</h1>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-2xl font-display font-bold text-volt">{fmtPrice(bike.price_cents)}</span>
          <StatusBadge status={bike.status} />
        </div>

        {/* Key specs grid */}
        <dl className="mt-6 grid grid-cols-2 gap-2 text-sm">
          {spec("Bouwjaar", bike.year)}
          {spec("Mileage", fmtKm(bike.mileage))}
          {spec("Motor", bike.engine_cc ? `${bike.engine_cc} cc` : null)}
          {spec("Vermogen", bike.power_kw ? `${Math.round(bike.power_kw)} pk` : null)}
        </dl>

        {bike.description && (
          <div className="mt-6 prose prose-invert prose-sm text-body leading-relaxed whitespace-pre-line">{bike.description}</div>
        )}

        {/* Direct contact CTAs */}
        <div className="mt-8 space-y-3">
          <a href={whatsappUrl(`Interesse in de ${bike.make} ${bike.model} (${bike.year}) — ${fmtPrice(bike.price_cents)}`)}
             className="block text-center px-5 py-3.5 rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
            WhatsApp ons over deze motor
          </a>
          <a href={`tel:${site.phone.replace(/\s/g, "")}`}
             className="block text-center px-5 py-3.5 rounded-xl border border-edge bg-panel hover:border-volt/60 transition-colors">
            Maak een afspraak om te komen kijken
          </a>
        </div>
      </div>
    </section>
  );
}

/* Improve SEO */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bike = listBikes().find((b) => b.slug === slug);
  return { title: bike ? `${bike.make} ${bike.model} — MotoSchurink` : "Motor te koop — MotoSchurink" };
}