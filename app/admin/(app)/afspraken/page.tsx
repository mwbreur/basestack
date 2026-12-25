import { Settings, Week } from "./Planner";
import { states } from "@/lib/scheduling";
import { changeStatus } from "./actions";
import { requireAreaPage } from "@/lib/auth";
import type { Metadata } from "next";
import { listAppointments, getAdminLang } from "@/lib/db";
import { t } from "@/lib/admin-i18n";
import { deleteAppointmentAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EntryCrm } from "@/components/EntryCrm";
import { Badge, EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Afspraken — admin" };

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; week?: string }>;
}) {
  const { username } = await requireAreaPage("appointments"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const query = await searchParams;
  const appts = listAppointments();
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">
        {t(lang, "afspraken.title")}
        <span className="text-body text-base font-normal ms-3">
          ({appts.length})
        </span>
      </h1>
      <Settings result={query.result} lang={lang} />
      {query.week !== undefined ? (
        <Week date={query.week} rows={appts} lang={lang} />
      ) : (
        <a className="inline-block underline" href="?week=now">
          {t(lang, "afspraken.viewWeekLink")}
        </a>
      )}

      {appts.length === 0 ? (
        <EmptyState
          title={t(lang, "afspraken.emptyTitle")}
          hint={t(lang, "afspraken.emptyHint")}
        />
      ) : (
        <ul className="space-y-3">
          {appts.map((a) => (
            <li
              id={"a" + a.id}
              key={a.id}
              className="rounded-xl border border-edge bg-panel/60 px-4 py-3 space-y-2"
            >
              <div className="flex items-center gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="font-semibold">
                    {a.name}· {a.service} {a.preferred_date?.replace("T", " ")}{" "}
                    {a.reserved_minutes &&
                      " (" + a.reserved_minutes + " min incl. buffer)"}
                  </div>
                  {a.state === "geannuleerd" ? (
                    <Badge tone="danger">{t(lang, "afspraken.canceledBadge")}</Badge>
                  ) : (
                    <form action={changeStatus}>
                      <input type="hidden" name="id" value={a.id} />
                      <select
                        aria-label="Status"
                        className="bg-panel"
                        name="state"
                        defaultValue={a.state || states[0]}
                      >
                        {states.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      <button className="ms-2 underline">{t(lang, "afspraken.saveStatus")}</button>
                    </form>
                  )}
                  {a.notes && (
                    <div className="text-sm text-body mt-0.5">{a.notes}</div>
                  )}
                </div>
                <div className="ms-auto flex gap-2">
                  <a
                    href={`tel:${a.phone.replace(/[^+\d]/g, "")}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 transition-colors"
                  >
                    bel {a.phone}
                  </a>
                  {a.email && (
                    <a
                      href={`mailto:${a.email}`}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold hover:bg-sky-500/20 transition-colors"
                    >
                      email
                    </a>
                  )}
                  <ConfirmForm
                    action={deleteAppointmentAction}
                    confirmMsg={t(lang, "afspraken.deleteConfirm")}
                    className="inline"
                  >
                    <input type="hidden" name="id" value={a.id} />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors"
                    >
                      {t(lang, "afspraken.delete")}
                    </button>
                  </ConfirmForm>
                </div>
              </div>
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">
                  → {t(lang, "afspraken.noteCustomerProgress")}
                </summary>
                <div className="mt-2">
                  <EntryCrm entity="afspraak" id={a.id} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
