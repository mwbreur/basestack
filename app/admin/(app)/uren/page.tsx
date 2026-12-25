import { getHoursRaw } from "@/lib/hours";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { getAdminLang } from "@/lib/db";
import { saveHours } from "./actions";
import { t } from "@/lib/admin-i18n";

export const dynamic = "force-dynamic"; // always show the stored values, never a build-time snapshot

const DAY_LABELS = ["uren.dayMon", "uren.dayTue", "uren.dayWed", "uren.dayThu", "uren.dayFri", "uren.daySat", "uren.daySun"] as const;
const DAY_KEYS = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const;

export default async function UrenPage() {
  const { username } = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username);
  const raw = getHoursRaw();
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">{t(lang, "uren.title")}</h1>
      <p className="text-body text-sm mb-6">{t(lang, "uren.intro")}</p>
      <form action={saveHours} className="space-y-3">
        {DAY_LABELS.map((label, i) => (
          <div key={label} className="flex items-center gap-3">
            <label htmlFor={DAY_KEYS[i]} className="w-28 shrink-0 text-sm text-body capitalize">{t(lang, label)}</label>
            <input id={DAY_KEYS[i]} name={DAY_KEYS[i]} defaultValue={raw[i]} placeholder={t(lang, "uren.hoursPlaceholder")}
              className="flex-1 rounded-xl bg-panel border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
          </div>
        ))}
        <button type="submit" className="mt-2 px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
          {t(lang, "uren.save")}
        </button>
      </form>
    </div>
  );
}
