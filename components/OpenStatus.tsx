"use client";

import { useEffect, useState } from "react";
import { t, type PublicLang } from "@/lib/public-i18n";

interface Entry { days: number[]; open: string; close: string }

/** Live "NU GEOPEND / NU GESLOTEN" pill computed in the browser from the shop's schedule,
 *  so it stays correct regardless of when the page was rendered. */
export function OpenStatus({ schedule, lang }: { schedule: Entry[]; lang: PublicLang }) {
  const [open, setOpen] = useState<boolean | null>(null);

  useEffect(() => {
    const compute = () => {
      const now = new Date();
      // schedule entries are Monday-first (0=maandag…6=zondag, see lib/hours.ts)
      // but Date.getDay() is Sunday-first — shift so lookup hits the right day.
      const day = (now.getDay() + 6) % 7;
      const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const today = schedule.find((s) => s.days.includes(day));
      setOpen(!!today && hm >= today.open && hm < today.close);
    };
    compute();
    const t = setInterval(compute, 60_000);
    return () => clearInterval(t);
  }, [schedule]);

  if (open === null) return null;
  return open ? (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> {t(lang, "openStatus.open")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-body/70">
      <span className="w-2 h-2 rounded-full bg-body/50" /> {t(lang, "openStatus.closed")}
    </span>
  );
}
