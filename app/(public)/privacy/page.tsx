import type { Metadata } from "next";
import { getPublicLang, t } from "@/lib/public-i18n";
import { pageSeo } from "@/lib/seo";

export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: t(lang, "privacy.metadata.title"), path: "/privacy" });
}

/** Placeholder copy — replace before launch with final legal text. All strings resolve via the
 *  NL/EN dicts (privacy.* keys) so the page never mixes languages; GDPR/AVG meaning per section
 *  is preserved: what is collected and why, no third-party sales, functional cookies only,
 *  30-day deletion, 10-year statutory retention for financial transactions, MotoSchurink
 *  responsibility / Autoriteit Persoonsgegevens. */
export default async function PrivacyPage() {
  const lang = await getPublicLang();
  return (
    <section className="mx-auto max-w-3xl px-4 py-10 space-y-6 text-body leading-relaxed">
      <h1 className="font-display text-3xl md:text-4xl font-bold text-on-ink">{t(lang, "privacy.title")}</h1>
      <p className="text-sm text-body/70"><em>{t(lang, "privacy.updatedLabel")} {t(lang, "privacy.updatedPlaceholder")}</em></p>

      {[
        ["privacy.s1.title", "privacy.s1.body"],
        ["privacy.s2.title", "privacy.s2.body"],
        ["privacy.s3.title", "privacy.s3.body"],
        ["privacy.s4.title", "privacy.s4.body"],
        ["privacy.s5.title", "privacy.s5.body"],
        ["privacy.s6.title", "privacy.s6.body"],
      ].map(([hKey, bKey]) => (
        <div key={hKey} className="rounded-xl border border-edge bg-panel/40 p-5">
          <h2 className="font-display text-lg font-semibold text-on-ink mb-2">{t(lang, hKey)}</h2>
          <p>{t(lang, bKey)}</p>
        </div>
      ))}
    </section>
  );
}