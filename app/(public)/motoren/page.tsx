import Link from "next/link";
import { getPublicLang, t } from "@/lib/public-i18n";
import { getSetting, listBikes, publicPhotos, listCategories } from "@/lib/db";
import { mediaUrl, thumbUrl } from "@/lib/urls";
import { resolveStorefrontTheme, STOREFRONT_THEME_KEY } from "@/lib/storefront-theme";
import { BikeCard } from "@/components/BikeParts";

export const dynamic = "force-dynamic"; // inventory changes in the admin must show up immediately

/** Sort whitelist — prevents SQL injection via the sort parameter. */
const SORTS = ["price_asc", "price_desc", "year_desc", "year_asc", "mileage_desc"] as const;

/** Shared chip styling so the category and sort bars read as one control family (issue #24 §5). */
const chip = (on: boolean) =>
  `px-3.5 py-2 rounded-lg text-sm border transition-colors ${on ? "bg-volt-action text-white border-volt" : "bg-panel text-body border-edge hover:text-on-ink"}`;

export default async function MotorenPage({ searchParams }: { searchParams: Promise<{ sort?: string; cat?: string }> }) {
  const lang = await getPublicLang();
  const showroom = resolveStorefrontTheme(getSetting(STOREFRONT_THEME_KEY)) === "showroom";
  const { sort, cat } = await searchParams;
  const valid = (SORTS as readonly string[]).includes(sort ?? "") ? sort : undefined;
  // Issue #24 §5: category chips (the #27 scoping plumbing was UI-less until now). An unknown or
  // missing ?cat= slug falls back to the full list — fail-open, same contract as the sort param.
  const cats = listCategories();
  const activeCat = cats.find((c) => c.slug === cat);
  const bikes = listBikes({ scope:"public", sort: valid, ...(activeCat ? { categoryIds: [activeCat.id] } : {}) }).filter((b) => !b.hidden).map((b) => ({ ...b, _thumb: publicPhotos(b.id)[0]?.path ?? null }));

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold mb-2">{t(lang, "bikes.titlePre")} <span className="text-volt">{t(lang, "bikes.titleAccent")}</span></h1>
      <p className="text-body mb-6">{t(lang, "bikes.subtitle")}</p>

      {/* Category chips — hidden when there is nothing to filter by (single/default catalog) */}
      {cats.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label={t(lang, "bikes.filterAll")}>
          <Link href="/motoren" className={chip(!activeCat)} aria-current={!activeCat ? "true" : undefined}>{t(lang, "bikes.filterAll")}</Link>
          {cats.map((c) => (
            <Link key={c.id} href={`/motoren?cat=${encodeURIComponent(c.slug)}`} className={chip(activeCat?.id === c.id)} aria-current={activeCat?.id === c.id ? "true" : undefined}>{c.label}</Link>
          ))}
        </div>
      )}

      {/* Sort bar */}
      <div className="flex flex-wrap gap-2 mb-8">
        {([["", t(lang, "bikes.sort.new")], ["price_asc", t(lang, "bikes.sort.priceAsc")], ["price_desc", t(lang, "bikes.sort.priceDesc")], ["year_desc", t(lang, "bikes.sort.yearDesc")], ["mileage_desc", t(lang, "bikes.sort.mileageDesc")]] as const).map(([value, label]) => (
          <Link key={value || "none"} href={value ? `/motoren?sort=${value}` : "/motoren"}
            className={chip(valid === value || (!value && !sort))}>
            {label}
          </Link>
        ))}
      </div>

      {bikes.length === 0 ? (
        <p className="text-center text-body border border-edge rounded-xl py-16">{t(lang, "bikes.empty")}{" "}
        <Link href="/inkoop" className="text-volt hover:underline">{t(lang, "bikes.sellIn")}</Link>.</p>
      ) : (
        // "product-grid" is the wizard's column-count hook (layout_grid / layout_mobile_cols).
        <div className="product-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bikes.map((b) => (
            <BikeCard key={b.id} bike={b} thumb={b._thumb ? mediaUrl(thumbUrl(b._thumb)) : null} showroom={showroom} lang={lang} />
          ))}
        </div>
      )}
    </section>
  );
}
/* Issue #38A: per-route SEO metadata (canonical + OG/Twitter) via lib/seo. */
import { pageSeo } from "@/lib/seo";
export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: `${t(lang, "bikes.titlePre")} ${t(lang, "bikes.titleAccent")}`, path: "/motoren" });
}
