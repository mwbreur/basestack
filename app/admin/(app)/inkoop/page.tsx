import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import Link from "next/link";
import { listInkoop, inkoopPhotos } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { setInkoopStatusAction, deleteInkoopAction, updateInkoopContactAction, addRequestPhotosAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EntryCustomerInfo, EntryNotes } from "@/components/EntryCrm";
import { Badge, EmptyState } from "@/components/ui";
import { cardCls } from "@/lib/ui";

export const metadata: Metadata = { title: "Inkoop inbox — admin" };

const STATUS_LABEL: Record<string, string> = {
  nieuw: "nieuw", beoordeeld: "beoordeeld", geaccepteerd: "geaccepteerd", afgekeurd: "afgekeurd",
};
/** Issue #24 §3: status → Badge tone map (rendered through the shared Badge primitive). */
const STATUS_TONE: Record<string, "info" | "warn" | "ok" | "danger"> = {
  nieuw: "info", beoordeeld: "warn", geaccepteerd: "ok", afgekeurd: "danger",
};

export default async function InkoopInboxPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireAreaPage("customers"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const rawPage = Number.parseInt(query.page ?? "1", 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  // Issue #24 §3: server-side search + pagination (crm/page.tsx pattern — the page stays a server component).
  const all = listInkoop();
  const visible = q
    ? all.filter((r) => `${r.name} ${r.kenteken}`.toLowerCase().includes(q.toLowerCase()))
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
    return `/admin/inkoop${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">Inkoop inbox
        <span className="text-body text-base font-normal ms-3">({all.length} verzoeken)</span>
      </h1>

      {/* Issue #24 §3: search form — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder="Zoek naam / kenteken…" className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">Filter</button>
        {filterActive && <Link href="/admin/inkoop" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">Herstel filters</Link>}
      </form>
      {q && <p className="text-xs text-body -mt-3">Filter actief: alleen &ldquo;{q}&rdquo; — {visible.length} van {all.length} aanvragen</p>}

      {visible.length === 0 && (
        <EmptyState
          title={all.length === 0 ? "Nog geen inkoop aanvragen" : `Geen aanvragen voor “${q}”`}
          hint={all.length === 0
            ? "Het formulier op de publieke site staat klaar — zodra iemand een motor invoert verschijnt hij hier."
            : "Pas de zoekterm aan of herstel het filter via de link hierboven."}
        />
      )}

      <ul className="space-y-4">
        {shown.map((r) => {
          const photos = inkoopPhotos(r.id);
          return (
            <li key={r.id} className={cardCls}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-display font-semibold text-lg">{r.name}
                    <span className="text-body/80 font-normal ms-2">· {r.kenteken}</span>
                  </div>
                  <div className="text-sm text-body mt-0.5">
                    {r.mileage.toLocaleString("nl-NL")} km · aanvraag {new Date(r.created_at * 1000).toLocaleDateString("nl-NL")}
                  </div>
                  {r.notes && <p className="text-sm text-body mt-1 max-w-prose whitespace-pre-wrap">{r.notes}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>{STATUS_LABEL[r.status] ?? r.status}</Badge>
                  {/* status dropdown — native POST back */}
                  <form action={setInkoopStatusAction as never} className="flex gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} className="text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-body">
                      {Object.keys(STATUS_LABEL).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                    <button type="submit" className="text-xs px-2.5 py-1.5 rounded-lg bg-volt/15 text-volt hover:bg-volt/25 transition-colors">OK</button>
                  </form>
                </div>
              </div>

              {photos.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {photos.map((p) => (
                    // eslint-disable-next-line next/image/no-img-element
                    <img key={p.id} src={mediaUrl(p.path)} alt="" className="h-20 w-28 object-cover rounded-lg border border-edge flex-shrink-0" />
                  ))}
                </div>
              )}

              {r.name && (
                <div className="flex flex-wrap gap-2 pt-1 border-t border-edge/60">
                  <a href={`tel:${r.phone.replace(/[^+\d]/g, "")}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 transition-colors">
                    bel {r.phone}
                  </a>
                  {r.email && (
                    <a href={`mailto:${r.email}`}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold hover:bg-sky-500/20 transition-colors">
                      {r.email}
                    </a>
                  )}
                  <ConfirmForm action={deleteInkoopAction as never} confirmMsg="Aanvraag permanent verwijderen?" className="ms-auto">
                    <input type="hidden" name="id" value={r.id} />
                    <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Verwijder</button>
                  </ConfirmForm>
                </div>
              )}
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">→ Contact &amp; klantgegevens</summary>
                <div className="mt-2 space-y-2 border-t border-edge/40 pt-2">
                  <form action={updateInkoopContactAction as never} className="flex flex-wrap gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input name="phone" defaultValue={r.phone} placeholder="Telefoon" maxLength={40} inputMode="tel"
                      className="w-40 text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
                    <input name="email" defaultValue={r.email ?? ""} placeholder="E-mail" maxLength={120} inputMode="email"
                      className="flex-1 min-w-40 text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
                    <button type="submit" className="text-xs px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">Opslaan</button>
                  </form>
                  <EntryCustomerInfo entity="inkoop" id={r.id} />
                </div>
              </details>
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">→ Foto's &amp; notities</summary>
                <div className="mt-2 space-y-2 border-t border-edge/40 pt-2">
                  <form action={addRequestPhotosAction as never} className="flex flex-wrap items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="file" name="photos" multiple accept="image/*"
                      className="text-xs text-body file:mr-2 file:px-2 file:py-1 file:rounded-lg file:border file:border-edge file:bg-panel file:text-body" />
                    <button type="submit" className="text-xs px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">Foto's toevoegen</button>
                  </form>
                  <EntryNotes entity="inkoop" id={r.id} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {totalPages > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label="Paginatie">
          {page > 1 ? <Link href={pageHref(page - 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">← Vorige</Link> : null}
          <span className="text-body">Pagina {page} / {totalPages}</span>
          {page < totalPages ? <Link href={pageHref(page + 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">Volgende →</Link> : null}
        </nav>
      )}
    </div>
  );
}