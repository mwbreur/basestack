import {hasPerm} from "@/lib/permissions";
import {tr} from "@/lib/vehicle";
import Link from "next/link";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import type { Metadata } from "next";
import { listBikes, bikePhotos, hasTranslation, getAdminLang } from "@/lib/db";
import { mediaUrl } from "@/lib/urls";
import { fmtPrice } from "@/lib/format";
import { saveBikeAction, setPriceAction, setBikeStatusAction, deleteBikeAction, toggleBikeHiddenAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { PhotoManager } from "@/components/PhotoManager";
import { Badge, EmptyState } from "@/components/ui";
import { cardCls } from "@/lib/ui";
import { t } from "@/lib/admin-i18n";

function statusCls(current: string, s: "available" | "reserved" | "sold"): string {
  const base = "px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors";
  const active = s === "available" ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
    : s === "reserved" ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
    : "bg-red-500/20 text-red-300 border-red-500/40";
  const idle = "opacity-60 hover:opacity-100";
  return current === s ? `${base} ${active}` : `${base} ${active} ${idle}`;
}

export const metadata: Metadata = { title: "Motoren — admin" };

export default async function AdminBikesPage({ searchParams }: { searchParams: Promise<{ deleted?: string; q?: string; page?: string }> }) {
  const { username,role } = await requireAreaPage("vehicles"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const query = await searchParams;
  const deleted = query.deleted;
  const q = (query.q ?? "").trim();
  const rawPage = Number.parseInt(query.page ?? "1", 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  // Issue #24 §3: server-side search + pagination (crm/page.tsx pattern — the page stays a server component).
  const all = listBikes({scope:"stock"});
  const visible = q
    ? all.filter((b) => `${b.make} ${b.model} ${b.year} ${b.kenteken} ${b.frame_number}`.toLowerCase().includes(q.toLowerCase()))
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
    return `/admin/bikes${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl md:text-3xl font-bold">Voorraad — {all.length} motor(en)</h1>
        <Link href="/admin/bikes/new"
          className="px-4 py-2.5 rounded-xl bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors glow-volt">
          {t(lang, "bikes.addArticle")}
        </Link>
      </header>

      {deleted && <p className="text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-4 py-2">{t(lang, "bikes.deleted")}</p>}

      {/* Issue #24 §3: search form — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder={t(lang, "bikes.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">{t(lang, "bikes.filter")}</button>
        {filterActive && <Link href="/admin/bikes" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">{t(lang, "bikes.resetFilters")}</Link>}
      </form>
      {q && <p className="text-xs text-body -mt-3">Filter actief: alleen &ldquo;{q}&rdquo; — {visible.length} van {all.length} motoren</p>}

      {visible.length === 0 ? (
        all.length === 0 ? (
          <EmptyState title={t(lang, "bikes.noBikesTitle")} hint={t(lang, "bikes.noBikesHint")} action={<Link href="/admin/bikes/new" className="text-volt hover:underline">{t(lang, "bikes.firstBike")}</Link>} />
        ) : (
          <EmptyState title={`Geen motoren voor “${q}”`} hint={t(lang, "bikes.searchHint")} />
        )
      ) : (
        <ul className="space-y-3">
          {shown.map((b) => {
            const photos = bikePhotos(b.id);
            const mainPhoto = photos[0];
            // Issue #42: translation status — EN ✓ when an English description override exists.
            const en = hasTranslation("bikes", b.id, "description", "en");
            return (
              <li key={b.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-3">
                  {/* thumbnail */}
                  {mainPhoto ? (
                    // eslint-disable-next-line next/image/no-img-element
                    <img src={mediaUrl(mainPhoto.path)} alt="" className="h-16 w-24 object-cover rounded-lg border border-edge" />
                  ) : (
                    <div className="h-16 w-24 rounded-lg border border-dashed border-edge flex items-center justify-center text-body/40 text-xs">{t(lang, "bikes.noPhoto")}</div>
                  )}

                  <div className="min-w-0">
                    <div className="font-display font-semibold text-lg leading-tight">
                      {b.make} {b.model} · <span className="text-body/80">{b.year}</span>
                      {Boolean(b.hidden) && (
                        <Badge tone="warn" className="ml-2 align-middle text-[10px] uppercase tracking-wide">{t(lang, "bikes.hiddenBadge")}</Badge>
                      )}
                    </div>
                    <div className="text-sm text-body">
                      {b.mileage.toLocaleString("nl-NL")} km
                      {b.engine_cc ? ` · ${b.engine_cc}cc` : ""}
                      {b.power_kw ? ` · ${b.power_kw} vermogen` : ""}
                    </div>
                  </div>

                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    {hasPerm(role,"customers")&&<Link className="text-sm underline px-2 py-1" href={"/admin/workshop/"+b.id+"?action=sale"}>{lang==="en"?"Sell":"Verkopen"}</Link>}
                    {/* status toggle — native form per state */}
                    {(["available", "reserved"] as const).map((s) => (
                      <form key={s} action={setBikeStatusAction as never} className="inline">
                        <input type="hidden" name="id" value={b.id} />
                        <input type="hidden" name="status" value={s} />
                        <button type="submit" className={statusCls(b.status, s)}>
                          {s === "available" ? t(lang, "bikes.statusAvailable") : s === "reserved" ? t(lang, "bikes.statusReserved") : t(lang, "bikes.statusSold")}
                        </button>
                      </form>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-edge/60">
                  {/* inline price edit */}
                  <form action={setPriceAction as never} className="flex items-center gap-2" title={t(lang, "bikes.priceTitle")}>
                    <input type="hidden" name="id" value={b.id} />
                    <input name="price_eur" defaultValue={String(b.price_cents / 100)} inputMode="decimal"
                      className="w-28 rounded-lg bg-panel border border-edge px-3 py-1.5 text-sm text-white focus:border-volt outline-none" />
                    <button type="submit" className="text-xs px-3 py-1.5 rounded-lg bg-volt/15 text-volt hover:bg-volt/25 transition-colors">{t(lang, "bikes.price")}</button>
                  </form>

                  <div className="ms-auto flex flex-wrap gap-2">
                    <span className={`self-center text-[10px] font-semibold tracking-wide ${en ? "text-emerald-300" : "text-body/40"}`}>EN {en ? "✓" : "—"}</span>
                    {b.hidden&&b.price_cents<5000?<span className="self-center text-xs text-amber-300">{lang==="en"?"Set an asking price before publishing":"Vul eerst de vraagprijs in"}</span>:<form action={toggleBikeHiddenAction as never} className="inline" title={b.hidden ? t(lang, "bikes.unhideTitle") : t(lang, "bikes.hideTitle")}>
                      <input type="hidden" name="id" value={b.id} />
                      <button type="submit" className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${b.hidden ? "border-amber-500/40 text-amber-300 hover:bg-amber-500/10" : "border-edge text-body hover:text-white hover:border-volt/60"}`}>
                        {b.hidden ? t(lang, "bikes.show") : t(lang, "bikes.hide")}
                      </button>
                    </form>}
                    <Link className="self-center text-sm underline" href={"/admin/workshop/"+b.id}>{tr(lang)("profile")}</Link>
                    <Link href={`/admin/bikes/${b.id}/edit`}
                      className="px-3 py-1.5 rounded-lg border border-edge text-sm hover:border-volt/60 hover:text-volt transition-colors">{t(lang, "bikes.edit")}</Link>
                    <ConfirmForm action={deleteBikeAction as never} confirmMsg={`${tr(lang)("archive")} ${b.make} ${b.model}?`}>
                      <input type="hidden" name="id" value={b.id} />
                      <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-sm text-red-300 hover:bg-red-500/10 transition-colors">{tr(lang)("archive")}</button>
                    </ConfirmForm>
                  </div>
                </div>

                <details className="pt-1">
                  <summary className="cursor-pointer text-xs text-body/70 hover:text-volt select-none">{t(lang, "bikes.managePhotos")} ({photos.length})</summary>
                  <div className="mt-3">
                    <PhotoManager bikeId={b.id} currentPathIds={photos.map((p) => ({ id: p.id, path: p.path }))} />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {totalPages > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label={t(lang, "bikes.pagination")}>
          {page > 1 ? <Link href={pageHref(page - 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">{t(lang, "bikes.previous")}</Link> : null}
          <span className="text-body">Pagina {page} / {totalPages}</span>
          {page < totalPages ? <Link href={pageHref(page + 1)} className="px-3 py-1.5 rounded-lg border border-edge text-body hover:text-white transition-colors">{t(lang, "bikes.next")}</Link> : null}
        </nav>
      )}
    </div>
  );
}