import { notFound } from "next/navigation";
import type { BikeRow } from "@/lib/db";
import { listBikes, bikePhotos } from "@/lib/db";
import { site } from "@/lib/site";
import { whatsappUrl } from "@/lib/site";
import { mediaUrl } from "@/lib/urls";
import { getPublicLang, t } from "@/lib/public-i18n";
import { resolveLocalized } from "@/lib/db";

import { StatusBadge, fmtPrice, fmtKm } from "@/components/BikeParts";
import { BikePhotoLightbox } from "@/components/BikePhotoLightbox";

/* Not exported for prerendering — inventory is dynamic. */
export const dynamic = "force-dynamic";

export default async function BikeDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const lang = await getPublicLang();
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
        <BikePhotoLightbox
          photos={photos.map((p) => ({ id: p.id, url: mediaUrl(p.path) }))}
          label={`${bike.make} ${bike.model}`}
          lang={lang}
        />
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
          {spec(t(lang, "detail.year"), bike.year)}
          {spec(t(lang, "detail.mileage"), fmtKm(bike.mileage))}
          {spec(t(lang, "detail.engine"), bike.engine_cc ? `${bike.engine_cc} cc` : null)}
          {spec(t(lang, "detail.power"), bike.power_kw ? `${Math.round(bike.power_kw)} pk` : null)}
        </dl>

        {(() => { const d = resolveLocalized(bike.description ?? "", "bikes", bike.id, "description", lang); return d ? (
          <div className="mt-6 prose prose-invert prose-sm text-body leading-relaxed whitespace-pre-line">{d}</div>
        ) : null; })()}

        {/* Direct contact CTAs */}
        <div className="mt-8 space-y-3">
          <a href={whatsappUrl(t(lang, "detail.whatsapp", { make: bike.make, model: bike.model, year: String(bike.year), price: fmtPrice(bike.price_cents) }))}
             className="block text-center px-5 py-3.5 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
            {t(lang, "detail.whatsapp")}
          </a>
          <a href={`tel:${site.phone.replace(/\s/g, "")}`}
             className="block text-center px-5 py-3.5 rounded-xl border border-edge bg-panel hover:border-volt/60 transition-colors">
            {t(lang, "detail.appointment")}
          </a>
        </div>
      </div>
    </section>
  );
}

/* Improve SEO */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const lang = await getPublicLang();
  const { slug } = await params;
  const bike = listBikes().find((b) => b.slug === slug);
  return pageSeo({ title: bike ? `${bike.make} ${bike.model} — MotoSchurink` : t(lang, "detail.metaFallback"), path: `/motoren/${slug}` });
}
import { pageSeo } from "@/lib/seo";
