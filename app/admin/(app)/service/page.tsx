import {intake} from "@/lib/orders";
import {totals,sum} from "@/lib/cost-math";
import {hours,voided} from "@/lib/costs";
import {getBikeCosts} from "@/lib/db";
import {stageLabel} from "@/lib/vehicle";
import {OrderForm} from "./OrderForm";
import {choices} from "@/lib/orders";
import {tr} from "@/lib/vehicle";
import {hasPerm} from "@/lib/permissions";
import Link from "next/link";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { db, listServiceJobs, listBikes, listJobTemplates, getAdminLang } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { EmptyState } from "@/components/ui";
import { deleteServiceJobAction } from "./actions";
import { fmtAmount } from "@/lib/format";
import { t } from "@/lib/admin-i18n";

export const metadata = { title: "Service — admin" };

const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });

export default async function ServicePage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string;bike?:string;customer?:string }> }) {
  const { username,role } = await requireAreaPage("jobs"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const rawPage = Number.parseInt(query.page ?? "1", 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  // Issue #24 §3: server-side search + pagination (crm/page.tsx pattern — the page stays a server component).
  const opt=choices(role);
  const canSee=hasPerm(role,"customers");
  const stages=new Map((db.prepare("SELECT j.id,s.name FROM service_jobs j JOIN job_statuses s ON s.id=j.status").all() as {id:number;name:string}[]).map(r=>[r.id,r.name]));
  const all = listServiceJobs().map(job=>{
    const bike=job.bike_id;
    if(!bike||!intake(job.id)?.internal)return job;
    return {...job,total_cents:voided(job.id)?0:sum(totals(getBikeCosts(bike,job.id),hours(bike,job.id)))};
  });
  const visible = q
    ? all.filter((j) => `${canSee?j.customer_name ?? "":""} ${j.description} ${opt.bikes.find(b=>b.id===j.bike_id)?.label??""} ${stages.get(j.id)??""}`.toLowerCase().includes(q.toLowerCase()))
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
  const locked = new Set((db.prepare("SELECT job_id FROM invoice_documents UNION SELECT job_id FROM work_links").pluck().all() as number[]));
  const bikes = listBikes();
  const templates = listJobTemplates(); // Issue #23 §2: optional template pre-fill on job creation
  const bikeName = (id: number | null) => {
    if (!id) return null;
    const b = bikes.find((x) => x.id === id);
    return b ? `${b.make} ${b.model} · ${b.kenteken||b.frame_number||"#"+b.id}` : null;
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">{tr(lang)("jobs")}
        <span className="text-body text-base font-normal ms-3">({all.length})</span>
      </h1>

      {/* Issue #24 §3: search form — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder={t(lang, "service.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">{t(lang, "service.filter")}</button>
        {filterActive && <Link href="/admin/service" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">{t(lang, "service.resetFilters")}</Link>}
      </form>
      {q && <p className="text-xs text-body -mt-3">Filter actief: alleen &ldquo;{q}&rdquo; — {visible.length} van {all.length} objecten</p>}

      <details className="space-y-3" open={!!query.bike||!!query.customer||!all.length} id="create">
        <summary className="cursor-pointer font-semibold text-volt">+ {tr(lang)("job")}</summary>
        <OrderForm key={[query.bike,query.customer].join("-")} lang={lang} {...opt} start={opt.bikes.find(b=>b.id===Number(query.bike))?.id} client={opt.rows?.find(c=>c.id===Number(query.customer))?.id} templates={templates}/>
      </details>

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
                  #{j.id} · {stageLabel(lang,stages.get(j.id)??"")} {canSee&&(j.customer_name?.trim() || <span className="text-body/70 italic font-normal">{t(lang,"service.anonymous")}</span>)}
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

    </div>
  );
}
