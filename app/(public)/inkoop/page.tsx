import { InkoopForm } from "@/components/InkoopForm";
import { getPublicLang, t } from "@/lib/public-i18n";
import { pageSeo } from "@/lib/seo";

export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: t(lang, "inkoop.metaTitle"), path: "/inkoop" });
}

export default async function InkoopPage() {
  const lang = await getPublicLang();
  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
        {t(lang, "inkoop.titlePre")} <span className="text-volt">{t(lang, "inkoop.titleAccent")}</span> {t(lang, "inkoop.titlePost")}
      </h1>
      <p className="text-body mb-8">{t(lang, "inkoop.intro")}</p>

      {/* Steps strip */}
      <ol className="mb-8 grid gap-2 text-sm text-body">
        {[
          t(lang, "inkoop.steps.1"),
          t(lang, "inkoop.steps.2"),
          t(lang, "inkoop.steps.3"),
          t(lang, "inkoop.steps.4"),
        ].map((s) => (
          <li key={s} className="rounded-lg border border-edge bg-panel px-4 py-2.5">{s}</li>
        ))}
      </ol>

      <InkoopForm lang={lang} />
    </section>
  );
}
