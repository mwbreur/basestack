import type { Metadata } from "next";
import { requireAreaPage, currentUser } from "@/lib/auth"; // Issue #77: page-level area guard
import Link from "next/link";
import { listInkoop, inkoopPhotos, getAdminLang } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { setInkoopStatusAction, deleteInkoopAction, updateInkoopContactAction, addRequestPhotosAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EntryCustomerInfo, EntryNotes } from "@/components/EntryCrm";
import { Badge, EmptyState } from "@/components/ui";
import { cardCls } from "@/lib/ui";
import { t } from "@/lib/admin-i18n";

// Issue #41: the browser-tab title follows the admin's UI language.
export async function generateMetadata(): Promise<Metadata> {
  const u = await currentUser();
  return { title: t(getAdminLang(u?.username ?? ""), "meta.inkoop") };
}

/** Status enum values stay data; only the display labels go through t(). */
const STATUS_LABEL_KEY: Record<string, string> = {
  nieuw: "inkoop.status.nieuw", beoordeeld: "inkoop.status.beoordeeld", geaccepteerd: "inkoop.status.geaccepteerd", afgekeurd: "inkoop.status.afgekeurd",
};
/** Issue #24 §3: status → Badge tone map (rendered through the shared Badge primitive). */
const STATUS_TONE: Record<string, "info" | "warn" | "ok" | "danger"> = {
  nieuw: "info", beoordeeld: "warn", geaccepteerd: "ok", afgekeurd: "danger",
};

export default async function InkoopInboxPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { username } = await requireAreaPage("customers"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #41: per-admin UI language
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
  const statusLabel = (s: string) => (STATUS_LABEL_KEY[s] ? t(lang, STATUS_LABEL_KEY[s]) : s);
  const pageHref = (p: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return `/admin/inkoop${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">{t(lang, "nav.inkoop")}
        <span className="text-body text-base font-normal ms-3">{t(lang, "inkoop.requestCount").replace("{n}", String(all.length))}</span>
      </h1>

      {/* Issue #24 §3: search form — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder={t(lang, "inkoop.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">{t(lang, "inkoop.filter")}</button>
        {filterActive && <Link href="/admin/inkoop" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">{t(lang, "inkoop.resetFilters")}</Link>}
      </form>
      {q && <p className="text-xs text-body -mt-3">{t(lang, "inkoop.filterActive").replace("{q}", q).replace("{shown}", String(visible.length)).replace("{total}", String(all.length))}</p>}

      {visible.length === 0 && (
        <EmptyState
          title={all.length === 0 ? t(lang, "inkoop.emptyTitle") : t(lang, "inkoop.searchEmpty").replace("{q}", q)}
          hint={all.length === 0
            ? t(lang, "inkoop.emptyHint")
            : t(lang, "inkoop.searchHint")}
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
                    {r.mileage.toLocaleString("nl-NL")} km · {t(lang, "inkoop.requestLabel")} {new Date(r.created_at * 1000).toLocaleDateString("nl-NL")}
                  </div>
                  {r.notes && <p className="text-sm text-body mt-1 max-w-prose whitespace-pre-wrap">{r.notes}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>{statusLabel(r.status)}</Badge>
                  {/* status dropdown — native POST back */}
                  <form action={setInkoopStatusAction as never} className="flex gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} className="text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-body">
                      {Object.keys(STATUS_LABEL_KEY).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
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
                    {t(lang, "inkoop.call")} {r.phone}
                  </a>
                  {r.email && (
                    <a href={`mailto:${r.email}`}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold hover:bg-sky-500/20 transition-colors">
                      {r.email}
                    </a>
                  )}
                  <ConfirmForm action={deleteInkoopAction as never} confirmMsg={t(lang, "inkoop.deleteConfirm")} className="ms-auto">
                    <input type="hidden" name="id" value={r.id} />
                    <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">{t(lang, "inkoop.delete")}</button>
                  </ConfirmForm>
                </div>
              )}
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">→ {t(lang, "inkoop.contactSummary")}</summary>
                <div className="mt-2 space-y-2 border-t border-edge/40 pt-2">
                  <form action={updateInkoopContactAction as never} className="flex flex-wrap gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input name="phone" defaultValue={r.phone} placeholder={t(lang, "inkoop.phonePlaceholder")} maxLength={40} inputMode="tel"
                      className="w-40 text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
                    <input name="email" defaultValue={r.email ?? ""} placeholder={t(lang, "inkoop.emailPlaceholder")} maxLength={120} inputMode="email"
                      className="flex-1 min-w-40 text-xs rounded-lg bg-panel border border-edge px-2 py-1.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
                    <button type="submit" className="text-xs px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "inkoop.save")}</button>
                  </form>
                  <EntryCustomerInfo entity="inkoop" id={r.id} lang={lang} />
                </div>
              </details>
              <details className="group">
                <summary className="cursor-pointer text-xs text-body hover:text-volt transition-colors select-none">→ {t(lang, "inkoop.photosSummary")}</summary>
                <div className="mt-2 space-y-2 border-t border-edge/40 pt-2">
                  <form action={addRequestPhotosAction as never} className="flex flex-wrap items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="file" name="photos" multiple accept="image/*"
                      className="text-xs text-body file:mr-2 file:px-2 file:py-1 file:rounded-lg file:border file:border-edge file:bg-panel file:text-body" />
                    <button type="submit" className="text-xs px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "inkoop.addPhotos")}</button>
                  </form>
                  <EntryNotes entity="inkoop" id={r.id} lang={lang} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {totalPages > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label={t(lang, "inkoop.pagination")}>
          {page > 1 ? <Link href={pageHref(page - 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">{t(lang, "inkoop.prevPage")}</Link> : null}
          <span className="text-body">{t(lang, "inkoop.pageLabel")} {page} / {totalPages}</span>
          {page < totalPages ? <Link href={pageHref(page + 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">{t(lang, "inkoop.nextPage")}</Link> : null}
        </nav>
      )}
    </div>
  );
}