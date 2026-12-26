import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { listJobFieldDefs, getAdminLang } from "@/lib/db";
import { createFieldDefAction, deleteFieldDefAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { Alert } from "@/components/ui"; // inline banner for failed writes (owner report 2026-12-26)
import { t } from "@/lib/admin-i18n";

export const metadata: Metadata = { title: "Jobvelden — admin" };

import { inputCls, cardCls } from "@/lib/ui"; // Issue #24 §1 design-system primitives

/** Issue #23 §2 tail: optional custom fields on job records. Definitions are data managed
 *  here (settings-gated); the values themselves are entered on each job's detail page
 *  (jobs-gated). Zero definitions = zero UI elsewhere (safe default, same as statuses). */
export default async function JobFieldDefsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { username } = await requireAreaPage("settings"); // defense-in-depth: refuses to render even if middleware config drifts
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const { error } = await searchParams; // failed writes redirect back with ?error= (actions never throw — see actions.ts docblock)
  const defs = listJobFieldDefs();

  return (
    <div className="space-y-6">
      <h1 className="font-display text-xl font-semibold text-white">{t(lang, "jobFields.title")}</h1>
      <p className="text-sm text-body/70">
        {t(lang, "jobFields.intro")}
      </p>

      {/* Inline error banner for failed writes; validation messages come from lib/db.ts. */}
      {error && <Alert tone="error">{error}</Alert>}

      {/* Create a definition */}
      <form action={createFieldDefAction} className={`${cardCls} space-y-3`}>
        <div className="text-xs font-semibold text-white uppercase tracking-wide">{t(lang, "jobFields.newField")}</div>
        <div className="flex flex-wrap gap-2">
          <input name="key" required placeholder={t(lang, "jobFields.fieldKeyPlaceholder")} className={`${inputCls} w-56`} />
          <input name="label" required placeholder={t(lang, "jobFields.fieldLabelPlaceholder")} className={`${inputCls} w-64`} />
          <select name="type" defaultValue="text" className={`${inputCls} w-40`}>
            <option value="text">{t(lang, "jobFields.textType")}</option>
            <option value="number">{t(lang, "jobFields.numberType")}</option>
            <option value="date">{t(lang, "jobFields.dateType")}</option>
            <option value="boolean">{t(lang, "jobFields.booleanType")}</option>
            <option value="select">{t(lang, "jobFields.selectType")}</option>
          </select>
          <input name="options" placeholder={t(lang, "jobFields.optionsPlaceholder")} className={`${inputCls} flex-1 min-w-64`} />
          <label className="flex items-center gap-2 rounded-lg border border-edge bg-ink px-3 py-2 text-xs text-white">
            <input type="checkbox" name="required" />
            Verplicht
          </label>
          <button type="submit" className="rounded-lg bg-volt-action px-4 py-2 text-sm font-semibold text-black hover:opacity-90">
            {t(lang, "jobFields.create")}
          </button>
        </div>
      </form>

      {defs.length === 0 && (
        <p className="text-sm text-body/60">{t(lang, "jobFields.empty")}</p>
      )}

      {/* Existing definitions */}
      {defs.length > 0 && (
        <div className="space-y-2">
          {defs.map((d) => (
            <div key={d.id} className={`${cardCls} flex items-center justify-between gap-3`}>
              <div>
                <span className="text-sm text-white font-medium">{d.label}</span>{" "}
                <span className="text-xs text-body/60">({d.field_key})</span>
                {d.type !== "boolean" && <span className="ml-2 text-[10px] uppercase text-body/50 tracking-wide">{d.type}</span>}
                {d.required && <span className="ml-2 text-[10px] uppercase text-red-300/80 tracking-wide">Verplicht</span>}
              </div>
              <ConfirmForm
                action={deleteFieldDefAction as never}
                confirmMsg={`Veld "${d.label}" verwijderen? Alle opgeslagen waarden voor dit veld worden gewist.`}
                className="shrink-0"
              >
                <input type="hidden" name="key" value={d.field_key} />
                <button type="submit" className="rounded-lg border border-edge px-2.5 py-1 text-xs font-semibold text-red-300 hover:border-red-400/40 hover:bg-red-500/10 transition-colors">
                  Verwijderen
                </button>
              </ConfirmForm>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}