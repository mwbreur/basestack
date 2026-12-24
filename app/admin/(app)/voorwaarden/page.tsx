import { getTermsText } from "@/lib/terms";
import { saveTermsAction } from "./actions";

export const dynamic = "force-dynamic"; // always show the stored text, never a build-time snapshot

export default function TermsAdminPage() {
  const text = getTermsText(); // pre-filled with exactly what is live (or the placeholder copy)
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">Algemene voorwaarden</h1>
      <p className="text-body text-sm mb-6">
        Beheert de tekst op <span className="text-white">/voorwaarden</span> (de &quot;Algemene voorwaarden&quot;-link in de voetbalkant van de hoofdpagina).
        Wijzigingen zijn direct live. Blanche regels scheiden paragrafen; een regel die begint met &quot;1.&quot;, &quot;2.&quot; … wordt als kop weergegeven.
      </p>
      <form action={saveTermsAction} className="space-y-3">
        <textarea name="text" defaultValue={text} rows={18} required maxLength={20000}
          placeholder={"1. Onderscheidende diensten\nMotoSchurink verricht onderhoud, reparatie en verkoop…\n\n2. Offertes en overeenkomsten\n…"}
          className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white text-sm leading-relaxed placeholder:text-body/50 focus:border-volt outline-none" />
        <button type="submit" className="px-6 py-3 rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          Opslaan
        </button>
      </form>
      {/* Issue #42: static bilingual hint (hardcoded NL — no i18n module in admin) */}
      <p className="text-xs text-body/60 mt-2">NL is de juridisch leidend text; EN vertaling is optioneel.</p>
    </div>
  );
}
