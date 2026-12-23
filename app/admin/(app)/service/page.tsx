import Link from "next/link";
import { db, listServiceJobs, listCatalog, listBikes } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { createServiceJobAction, deleteServiceJobAction, addCatalogItemAction, updateCatalogItemAction, deleteCatalogItemAction } from "./actions";

export const metadata = { title: "Service — admin" };

const euro = (cents: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });

export default async function ServicePage() {
  const jobs = listServiceJobs();
  const locked = new Set((db.prepare("SELECT job_id FROM invoice_documents").pluck().all() as number[]));
  const catalog = listCatalog();
  const bikes = listBikes();
  const bikeName = (id: number | null) => {
    if (!id) return null;
    const b = bikes.find((x) => x.id === id);
    return b ? `${b.make} ${b.model} (${b.year})` : null;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">Service
        <span className="text-body text-base font-normal ms-3">({jobs.length} objects)</span>
      </h1>

      {/* new job */}
      <form action={createServiceJobAction} className="rounded-xl border border-edge bg-panel p-5 space-y-3">
        <div className="font-display font-semibold text-white text-sm">Nieuw service object</div>
        <div className="flex flex-wrap gap-2">
          <select name="bike_id" defaultValue="" className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
            <option value="">— geen motor koppelen —</option>
            {bikes.map((b) => <option key={b.id} value={b.id}>{b.make} {b.model} ({b.year})</option>)}
          </select>
          <input name="customer_name" placeholder="Naam klant (leeg = anoniem)" maxLength={120}
            className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
        <textarea name="description" rows={2} placeholder="Wat moet er gebeuren? (reparatie, APK, onderhoud…)" maxLength={2000}
          className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
        <button type="submit" className="px-5 py-2.5 rounded-lg bg-volt hover:bg-volt-dim text-white text-sm font-semibold transition-colors">Object aanmaken →</button>
      </form>

      {/* job list */}
      {jobs.length === 0 ? (
        <p className="text-body text-sm border border-edge rounded-xl p-6 text-center">Nog geen service objecten.</p>
      ) : (
        <ul className="space-y-2">
          {jobs.map((j) => (
            <li key={j.id} className="rounded-xl border border-edge bg-panel/60 p-3 flex flex-wrap items-center gap-3">
              <Link href={`/admin/service/${j.id}`} className="flex-1 min-w-0 hover:bg-panel rounded-lg px-2 py-1 transition-colors">
                <div className="text-white text-sm font-semibold truncate">
                  {j.customer_name?.trim() || <span className="text-body/70 italic font-normal">anoniem</span>}
                  {bikeName(j.bike_id) && <span className="text-body font-normal ms-2">· {bikeName(j.bike_id)}</span>}
                </div>
                {j.description && <div className="text-xs text-body truncate mt-0.5">{j.description}</div>}
                <div className="text-xs text-body/60 mt-0.5">{fmtDate(j.created_at)}</div>
              </Link>
              <div className="text-volt text-sm font-semibold whitespace-nowrap">{euro(j.total_cents)}</div>
              {!locked.has(j.id) && <ConfirmForm action={deleteServiceJobAction as never} confirmMsg={`Service object #${j.id} incl. factuur verwijderen?`} className="shrink-0">
                <input type="hidden" name="id" value={j.id} />
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Verwijderen</button>
              </ConfirmForm>}
            </li>
          ))}
        </ul>
      )}

      {/* parts catalog management */}
      <details className="rounded-xl border border-edge bg-panel/40 p-4">
        <summary className="cursor-pointer text-sm text-body hover:text-volt transition-colors select-none">→ Onderdelencatalogus beheren ({catalog.length} onderdelen)</summary>
        <div className="mt-3 space-y-3">
          <form action={addCatalogItemAction} className="flex flex-wrap gap-2">
            <input name="name" placeholder="Nieuw onderdeel…" required maxLength={120}
              className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <input name="price" type="number" step="0.01" min="0" placeholder="Prijs (€)" required
              className="w-32 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">Toevoegen</button>
          </form>
          {catalog.length > 0 && (
            <ul className="grid sm:grid-cols-2 gap-1.5">
              {catalog.map((c) => (
                <li key={c.id} className="rounded-lg bg-panel/60 border border-edge px-3 py-1.5 space-y-1">
                  {/* two-row card: info row never warps, editor expands downward in column flow */}
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-white flex-1 truncate">{c.name}</span>
                    <span className="text-body whitespace-nowrap">{euro(c.price_cents)}</span>
                   <form action={deleteCatalogItemAction} className="shrink-0">
                     <input type="hidden" name="id" value={c.id} />
                     <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">Verwijderen</button>
                   </form>
                  </div>
                  <details>
                    <summary className="w-fit cursor-pointer select-none text-xs text-volt/80 hover:text-volt transition-colors">Aanpassen</summary>
                    <form action={updateCatalogItemAction} className="flex flex-wrap gap-1.5 mt-1.5">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="name" defaultValue={c.name} required maxLength={120}
                        className="flex-1 min-w-0 text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                      <input name="price" type="number" step="0.01" min="0" defaultValue={(c.price_cents / 100).toFixed(2)} required
                        className="w-28 shrink-0 text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                      <button type="submit" className="shrink-0 text-xs px-2.5 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">Opslaan</button>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}
