import { getTermsText } from "@/lib/terms";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { saveTermsAction } from "./actions";
import { getAdminLang } from "@/lib/db";
import { inputCls } from "@/lib/ui"; // issue #69: single source of primitives
import { t } from "@/lib/admin-i18n";

export const dynamic = "force-dynamic"; // always show the stored text, never a build-time snapshot

export default async function TermsAdminPage() {
  const { username } = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username);
  const text = getTermsText(); // pre-filled with exactly what is live (or the placeholder copy)
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">{t(lang, "voorwaarden.title")}</h1>
      <p className="text-body text-sm mb-6">
        {t(lang, "voorwaarden.introLead")} <span className="text-white">/voorwaarden</span> {t(lang, "voorwaarden.introTail")}
      </p>
      <form action={saveTermsAction} className="space-y-3">
        <textarea name="text" defaultValue={text} rows={18} required maxLength={20000}
          placeholder={t(lang, "voorwaarden.textPlaceholder")}
          className={inputCls} />
        <button type="submit" className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          {t(lang, "voorwaarden.save")}
        </button>
      </form>
      {/* Issue #42: static bilingual hint (hardcoded NL — no i18n module in admin) */}
      <p className="text-xs text-body/60 mt-2">{t(lang, "voorwaarden.langHint")}</p>
    </div>
  );
}
