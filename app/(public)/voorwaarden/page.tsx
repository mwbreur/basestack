import type { Metadata } from "next";
import { getTermsText } from "@/lib/terms";
import { getPublicLang, t } from "@/lib/public-i18n";

export async function metadata(): Promise<Metadata> {
  const lang = await getPublicLang();
  return { title: t(lang, "terms.metadata.title") };
}
export const dynamic = "force-dynamic"; // always render the current stored text, never a build-time snapshot

/** Public terms page. Text is managed at /admin/voorwaarden; falls back to launch placeholder copy. */
export default async function TermsPage() {
  const lang = await getPublicLang();
  const blocks = getTermsText().split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
  return (
    <section className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <h1 className="font-display text-3xl md:text-4xl font-bold text-white">{t(lang, "terms.heading")}</h1>
      {blocks.map((p, i) => {
        const m = p.match(/^(\d+\.\s[^\n]+)\n([\s\S]*)$/); // numbered heading + body paragraph
        if (m) return (
          <div key={i} className="rounded-xl border border-edge bg-panel/40 p-5">
            <h2 className="font-display text-lg font-semibold text-white mb-2">{m[1]}</h2>
            <p className="text-body leading-relaxed whitespace-pre-wrap">{m[2]}</p>
          </div>
        );
        return <p key={i} className="text-body leading-relaxed whitespace-pre-wrap">{p}</p>;
      })}
    </section>
  );
}
