import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { listJobStatuses, listStatusTransitions } from "@/lib/db";
import { createStatusAction, deleteStatusAction, saveTransitionsAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";

export const metadata: Metadata = { title: "Statussen — admin" };

import { inputCls, cardCls } from "@/lib/ui"; // Issue #24 §1 design-system primitives

/** Issue #23 §4: configurable job workflow statuses. Each status card collects its
 *  outgoing transitions (checkboxes); a status blocks moves only when at least one
 *  transition is checked — "enforce only what is configured". Leaving everything
 *  unchecked keeps that status unenforced, so work never gets stuck. */
export default async function StatusesPage() {
  await requireAreaPage("settings"); // defense-in-depth: refuses to render even if middleware config drifts
  const statuses = listJobStatuses();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="font-display text-xl font-semibold text-white">Statussen</h1>
      <p className="text-sm text-body/70">
        Configureer de workflow-statussen voor service jobs. Een status blokkeerovergangen alleen
        als er minimaal één overgang is afgevinkt; zolang een status geen overgangen heeft blijft
        alles toegestaan (werk loopt nooit vast).
      </p>

      {/* Create new status */}
      <form action={createStatusAction} className={`${cardCls} space-y-3`}>
        <div className="text-xs font-semibold text-white uppercase tracking-wide">Nieuwe status</div>
        <div className="flex flex-wrap gap-2">
          <input name="name" required placeholder="Naam (bijv. Onderweg)" className={`${inputCls} max-w-xs`} />
          <input type="number" name="position" placeholder="Volgorde (leeg = achteraan)" className={`${inputCls} w-48`} />
          <button type="submit" className="rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-black hover:opacity-90">
            Aanmaken
          </button>
        </div>
      </form>

      {statuses.length === 0 && (
        <p className="text-sm text-body/60">
          Nog geen statussen geconfigureerd — service jobs worden niet van status voorzien (standgedrag).
        </p>
      )}

      {/* One card per status: its name + the transitions it may trigger */}
      {statuses.map((s) => {
        const outgoing = new Set(listStatusTransitions(s.id));
        return (
          <div key={s.id} className={`${cardCls} space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white uppercase tracking-wide">
                Status: {s.name} <span className="text-body/50 normal-case">(id {s.id})</span>
              </div>
              <ConfirmForm
                action={deleteStatusAction as never}
                confirmMsg={`Status "${s.name}" verwijderen? Jobs met deze status krijgen daarna geen status meer (NULL).`}
                className="shrink-0"
              >
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className="rounded-lg border border-edge px-2.5 py-1 text-xs font-semibold text-red-300 hover:border-red-400/40 hover:bg-red-500/10 transition-colors">
                  Verwijderen
                </button>
              </ConfirmForm>
            </div>
            <form action={saveTransitionsAction} className="space-y-2">
              <input type="hidden" name="from_id" value={s.id} />
              <div className="flex flex-wrap gap-1.5">
                {statuses.filter((o) => o.id !== s.id).length === 0 && (
                  <span className="text-xs text-body/60">— nog geen andere statussen; maak eerst een extra status aan —</span>
                )}
                {statuses.filter((o) => o.id !== s.id).map((o) => (
                  <label key={o.id} className="flex items-center gap-1.5 rounded-lg border border-edge bg-ink px-2.5 py-1.5 text-xs text-white">
                    <input type="checkbox" name="to_id" value={o.id} defaultChecked={outgoing.has(o.id)} />
                    {o.name}
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <button type="submit" className="rounded-lg bg-volt px-3 py-1.5 text-xs font-semibold text-black hover:opacity-90">
                  Overgangen opslaan
                </button>
              </div>
            </form>
          </div>
        );
      })}
    </div>
  );
}