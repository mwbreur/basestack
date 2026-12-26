import { getCustomerInfo, listEntryNotes } from "@/lib/db";
import { addEntryNoteAction, deleteEntryNoteAction, saveCustomerInfoAction, updateEntryNoteAction } from "@/app/admin/(app)/crm/actions";
import { t } from "@/lib/admin-i18n";

const fmtNote = (ts: number) =>
  new Date(ts * 1000).toLocaleString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Editable postcode/address form for one entry (inkoop request or afspraak). */
export function EntryCustomerInfo({ entity, id, lang }: { entity: "inkoop" | "afspraak"; id: number; lang?: string }) {
  const info = getCustomerInfo(entity, id);
  return (
    <form action={saveCustomerInfoAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input name="postcode" defaultValue={info.postcode} placeholder="Postcode" maxLength={10} inputMode="text"
        className="w-28 text-sm rounded-lg bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none" />
      <input name="address" defaultValue={info.address} placeholder={t(lang, "entry.addressPlaceholder")} maxLength={120}
        className="flex-1 min-w-40 text-sm rounded-lg bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none" />
      <button type="submit" className="text-xs px-3 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "entry.save")}</button>
    </form>
  );
}

/** Timestamped progress/discussion notes log + add-note form for one entry. */
export function EntryNotes({ entity, id, lang }: { entity: "inkoop" | "afspraak"; id: number; lang?: string }) {
  const notes = listEntryNotes(entity, id);
  return (
    <>
      {notes.length > 0 && (
        <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 text-xs bg-panel/60 border border-edge rounded-lg px-3 py-2">
              <span className="text-body/60 whitespace-nowrap pt-px">{fmtNote(n.created_at)}</span>
              <span className="text-white flex-1 whitespace-pre-wrap break-words">{n.note}</span>
              <details className="shrink-0">
                <summary className="cursor-pointer select-none text-volt/80 hover:text-volt transition-colors">{t(lang, "entry.editSummary")}</summary>
                <form action={updateEntryNoteAction} className="flex gap-1.5 mt-1.5 min-w-56">
                  <input type="hidden" name="entity" value={entity} />
                  <input type="hidden" name="id" value={n.id} />
                  <input name="note" defaultValue={n.note} maxLength={2000} required
                    className="flex-1 text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                  <button type="submit" className="text-xs px-2.5 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "entry.save")}</button>
                </form>
              </details>
              <form action={deleteEntryNoteAction} className="shrink-0">
                <input type="hidden" name="entity" value={entity} />
                <input type="hidden" name="id" value={n.id} />
                <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors whitespace-nowrap">{t(lang, "entry.delete")}</button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {/* add note */}
      <form action={addEntryNoteAction} className="flex gap-2">
        <input type="hidden" name="entity" value={entity} />
        <input type="hidden" name="id" value={id} />
        <input name="note" placeholder={t(lang, "entry.notePlaceholder")} maxLength={500}
          className="flex-1 text-sm rounded-lg bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        <button type="submit" className="text-xs px-4 py-2 rounded-lg bg-volt-action hover:bg-volt-dim text-white font-semibold transition-colors">{t(lang, "entry.addNote")}</button>
      </form>
    </>
  );
}

/** Combined CRM block (customer info + notes log) — used on the afspraken page. */
export function EntryCrm({ entity, id, lang }: { entity: "inkoop" | "afspraak"; id: number; lang?: string }) {
  return (
    <div className="space-y-3 border-t border-edge/60 pt-3">
      <EntryCustomerInfo entity={entity} id={id} lang={lang} />
      <EntryNotes entity={entity} id={id} lang={lang} />
    </div>
  );
}