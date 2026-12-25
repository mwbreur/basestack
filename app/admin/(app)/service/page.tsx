import Link from "next/link";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { db, listServiceJobs, listCatalog, listBikes, listJobTemplates, getAdminLang } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EmptyState } from "@/components/ui";
import { createServiceJobAction, deleteServiceJobAction, addCatalogItemAction, updateCatalogItemAction, deleteCatalogItemAction } from "./actions";
import { fmtAmount } from "@/lib/format";
import { t } from "@/lib/admin-i18n";

export const metadata = { title: "Service — admin" };

const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });

export default async function ServicePage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { username } = await requireAreaPage("jobs"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const rawPage = Number.parseInt(query.page ?? "1", 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  // Issue #24 §3: server-side search + pagination (crm/page.tsx pattern — the page stays a server component).
  const all = listServiceJobs();
  const visible = q
    ? all.filter((j) => `${j.customer_name ?? ""} ${j.description}`.toLowerCase().includes(q.toLowerCase()))
    : all;
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const shown = visible.slice((page - 1) * pageSize, page * pageSize);
  const filterActive = Boolean(q || query.page);
  const pageHref = (p: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return `/admin/service${qs ? `?${qs}` : ""}`;
  };
  const locked = new Set((db.prepare("SELECT job_id FROM invoice_documents").pluck().all() as number[]));
  const catalog = listCatalog();
  const bikes = listBikes();
  const templates = listJobTemplates(); // Issue #23 §2: optional template pre-fill on job creation
  const bikeName = (id: number | null) => {
    if (!id) return null;
    const b = bikes.find((x) => x.id === id);
    return b ? `${b.make} ${b.model} (${b.year})` : null;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">Service
        <span className="text-body text-base font-normal ms-3">({all.length} objects)</span>
      </h1>

      {/* Issue #24 §3: search form — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder={t(lang, "service.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">{t(lang, "service.filter")}</button>
        {filterActive && <Link href="/admin/service" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">{t(lang, "service.resetFilters")}</Link>}
      </form>
      {q && <p className="text-xs text-body -mt-3">Filter actief: alleen &ldquo;{q}&rdquo; — {visible.length} van {all.length} objecten</p>}

      {/* new job */}
      <form action={createServiceJobAction} className="rounded-xl border border-edge bg-panel p-5 space-y-3">
        <div className="font-display font-semibold text-white text-sm">{t(lang, "service.newJobTitle")}</div>
        <div className="flex flex-wrap gap-2">
          <select name="bike_id" defaultValue="" className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
            <option value="">{t(lang, "service.noBikeOption")}</option>
            {bikes.map((b) => <option key={b.id} value={b.id}>{b.make} {b.model} ({b.year})</option>)}
          </select>
          <input name="customer_name" placeholder={t(lang, "service.customerNamePlaceholder")} maxLength={120}
            className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
        <textarea name="description" rows={2} placeholder={t(lang, "service.descriptionPlaceholder")} maxLength={2000}
          className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
        {templates.length > 0 && (
          <select name="template_id" defaultValue="" className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
            <option value="">{t(lang, "service.noTemplateOption")}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>Template: {t.name} ({t.item_count} {(t.item_count === 1 ? "item" : "items")})</option>)}
          </select>
        )}
        <button type="submit" className="px-5 py-2.5 rounded-lg bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors">{t(lang, "service.createJobButton")}</button>
      </form>

      {/* job list */}
      {visible.length === 0 ? (
        all.length === 0 ? (
          <EmptyState title={t(lang, "service.noJobsTitle")} hint={t(lang, "service.noJobsHint")} />
        ) : (
          <EmptyState title={`Geen service objecten voor “${q}”`} hint={t(lang, "service.searchHint")} />
        )
      ) : (
        <ul className="space-y-2">
          {shown.map((j) => (
            <li key={j.id} className="rounded-xl border border-edge bg-panel/60 p-3 flex flex-wrap items-center gap-3">
              <Link href={`/admin/service/${j.id}`} className="flex-1 min-w-0 hover:bg-panel rounded-lg px-2 py-1 transition-colors">
                <div className="text-white text-sm font-semibold truncate">
                  {j.customer_name?.trim() || <span className="text-body/70 italic font-normal">anoniem</span>}
                  {bikeName(j.bike_id) && <span className="text-body font-normal ms-2">· {bikeName(j.bike_id)}</span>}
                </div>
                {j.description && <div className="text-xs text-body truncate mt-0.5">{j.description}</div>}
                <div className="text-xs text-body/60 mt-0.5">{fmtDate(j.created_at)}</div>
              </Link>
              <div className="text-volt text-sm font-semibold whitespace-nowrap">{fmtAmount(j.total_cents)}</div>
              {!locked.has(j.id) && <ConfirmForm action={deleteServiceJobAction as never} confirmMsg={`Service object #${j.id} incl. factuur verwijderen?`} className="shrink-0">
                <input type="hidden" name="id" value={j.id} />
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">{t(lang, "service.delete")}</button>
              </ConfirmForm>}
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label={t(lang, "service.pagination")}>
          {page > 1 ? <Link href={pageHref(page - 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">← Vorige</Link> : null}
          <span className="text-body">{t(lang, "service.pageLabel")} {page} / {totalPages}</span>
          {page < totalPages ? <Link href={pageHref(page + 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">{t(lang, "service.nextPage")}</Link> : null}
        </nav>
      )}

      {/* parts catalog management */}
      <details className="rounded-xl border border-edge bg-panel/40 p-4">
        <summary className="cursor-pointer text-sm text-body hover:text-volt transition-colors select-none">→ Onderdelencatalogus beheren ({catalog.length} onderdelen)</summary>
        <div className="mt-3 space-y-3">
          <form action={addCatalogItemAction} className="flex flex-wrap gap-2">
            <input name="name" placeholder={t(lang, "service.newItemPlaceholder")} required maxLength={120}
              className="flex-1 min-w-40 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <input name="price" type="number" step="0.01" min="0" placeholder={t(lang, "service.pricePlaceholder")} required
              className="w-32 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "service.addButton")}</button>
          </form>
          {catalog.length > 0 && (
            <ul className="grid sm:grid-cols-2 gap-1.5">
              {catalog.map((c) => (
                <li key={c.id} className="rounded-lg bg-panel/60 border border-edge px-3 py-1.5 space-y-1">
                  {/* two-row card: info row never warps, editor expands downward in column flow */}
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-white flex-1 truncate">{c.name}</span>
                    <span className="text-body whitespace-nowrap">{fmtAmount(c.price_cents)}</span>
                   <form action={deleteCatalogItemAction} className="shrink-0">
                     <input type="hidden" name="id" value={c.id} />
                     <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">{t(lang, "service.delete")}</button>
                   </form>
                  </div>
                  <details>
                    <summary className="w-fit cursor-pointer select-none text-xs text-volt/80 hover:text-volt transition-colors">{t(lang, "service.editSummary")}</summary>
                    <form action={updateCatalogItemAction} className="flex flex-wrap gap-1.5 mt-1.5">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="name" defaultValue={c.name} required maxLength={120}
                        className="flex-1 min-w-0 text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                      <input name="price" type="number" step="0.01" min="0" defaultValue={(c.price_cents / 100).toFixed(2)} required
                        className="w-28 shrink-0 text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                      <button type="submit" className="shrink-0 text-xs px-2.5 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "service.saveButton")}</button>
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
