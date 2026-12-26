import { getPublicLang, t } from "@/lib/public-i18n";
import { pageSeo } from "@/lib/seo";
import type { Metadata } from "next";
export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: t(lang, "over.metadata.title"), path: "/over" });
}

/* Placeholder photography blocks — replace with real .webp files in /public or uploads/ later. */
const Placeholder = ({ label }: { label: string }) => (
  <div className="aspect-[4/3] rounded-xl border border-edge bg-gradient-to-br from-panel via-ink to-volt/20 flex items-end p-4">
    <span className="text-xs text-body/60">{label}</span>
  </div>
);

export default async function OverPage() {
  const lang = await getPublicLang();
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-6">{t(lang, "over.titlePre")} <span className="text-volt">MotoSchurink</span></h1>

      <div className="grid gap-8 md:grid-cols-2 items-start">
        <div className="prose prose-invert sm:prose-base text-body leading-relaxed space-y-4 [&_p]:mt-3">
          {t(lang, "over.p1")}
          {t(lang, "over.p2")}
          {t(lang, "over.p3")}
        </div>
        <div className="grid gap-3 grid-cols-2">
          <Placeholder label={t(lang, "over.phWorkshop")} />
          <Placeholder label={t(lang, "over.phOwner")} />
          <Placeholder label={t(lang, "over.phStreet")} />
          <Placeholder label={t(lang, "over.phDetail")} />
        </div>
      </div>

      {/* Stats / thatch */}
      <div className="mt-12 grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        {[["10+", t(lang, "over.stat.years")], ["2.400+", t(lang, "over.stat.inspections")], ["4.9/5", t(lang, "over.stat.rating")], ["Dealer", t(lang, "over.stat.partner")]].map(([n, l]) => (
          <div key={l} className="rounded-xl border border-edge bg-panel py-5">
            <div className="font-display text-2xl font-bold text-volt">{n}</div>
            <div className="text-xs text-body mt-1">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}