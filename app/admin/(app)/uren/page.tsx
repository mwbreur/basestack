import { getHoursRaw } from "@/lib/hours";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { saveHours } from "./actions";

export const dynamic = "force-dynamic"; // always show the stored values, never a build-time snapshot

const DAY_LABELS = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"] as const;
const DAY_KEYS = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const;

export default async function UrenPage() {
  await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const raw = getHoursRaw();
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">Openingstijden</h1>
      <p className="text-body text-sm mb-6">Per dag in te vullen — vul &quot;gesloten&quot; in voor een vrije dag of feestdag. Wijzigingen zijn direct live.</p>
      <form action={saveHours} className="space-y-3">
        {DAY_LABELS.map((label, i) => (
          <div key={label} className="flex items-center gap-3">
            <label htmlFor={DAY_KEYS[i]} className="w-28 shrink-0 text-sm text-body capitalize">{label}</label>
            <input id={DAY_KEYS[i]} name={DAY_KEYS[i]} defaultValue={raw[i]} placeholder="bijv. 09:00 – 17:30 of gesloten"
              className="flex-1 rounded-xl bg-panel border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
          </div>
        ))}
        <button type="submit" className="mt-2 px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          Opslaan
        </button>
      </form>
    </div>
  );
}
