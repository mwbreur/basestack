import { getTermsText } from "@/lib/terms";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { saveTermsAction } from "./actions";
import { inputCls } from "@/lib/ui"; // issue #69: single source of primitives

export const dynamic = "force-dynamic"; // always show the stored text, never a build-time snapshot

export default async function TermsAdminPage() {
  await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const text = getTermsText(); // pre-filled with exactly what is live (or the placeholder copy)
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">Algemene voorwaarden</h1>
      <p className="text-body text-sm mb-6">
        Beheert de tekst op <span className="text-white">/voorwaarden</span> (de &quot;Algemene voorwaarden&quot;-link in de voetbalkant van de hoofdpagina).
        Wijzigingen zijn direct live. Blanche regels scheiden paragrafen; een regel die begint met &quot;1.&quot;, &quot;2.&quot; … wordt als kop weergegeven.
      </p>
      <form action={saveTermsAction} className="space-y-3">
        <textarea name="text" defaultValue={text} rows={18} required maxLength={20000}
          placeholder={"1. Onderscheidende diensten\nMotoSchurink verricht onderhoud, reparatie en verkoop…\n\n2. Offertes en overeenkomsten\n…"}
          className={inputCls} />
        <button type="submit" className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          Opslaan
        </button>
      </form>
      {/* Issue #42: static bilingual hint (hardcoded NL — no i18n module in admin) */}
      <p className="text-xs text-body/60 mt-2">NL is de juridisch leidend text; EN vertaling is optioneel.</p>
    </div>
  );
}
