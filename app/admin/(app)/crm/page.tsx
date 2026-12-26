import Link from "next/link";
import { requireAreaPage, currentUser } from "@/lib/auth";
import { db, ENQUIRY_STATUSES, getAdminLang, listEnquiries, listEntryNotes, listServiceJobs } from "@/lib/db";
import { collectCustomerTimeline, type TimelineEvent, type TimelineReaders } from "@/lib/timeline"; // Issue #99: derived history, no new tables
import { t } from "@/lib/admin-i18n";
import { convertEnquiryAction, setEnquiryOwnerAction, setEnquiryStatusAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";

// Issue #41: the browser-tab title follows the admin's UI language.
export async function generateMetadata() {
  const u = await currentUser();
  return { title: t(getAdminLang(u?.username ?? ""), "meta.crm") };
}

const fmt = (s: number) => new Date(s * 1000).toLocaleDateString("nl-NL");
const fmtAt = (isoTs: string) => new Date(isoTs).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" });

/** Issue #99: injected readers over existing records — derivation only, nothing is stored. */
function dbTimelineReaders(): TimelineReaders {
  return {
    enquiries: () => db.prepare(`
      SELECT 'inkoop' AS source, i.id, i.name, i.phone, i.email, i.kenteken AS topic, i.created_at AS received_at,
             COALESCE(o.status,'nieuw') AS status, NULL AS reminder_sent
      FROM inkoop_requests i LEFT JOIN enquiry_overlay o ON o.entity='inkoop' AND o.entity_id=i.id
      UNION ALL
      SELECT 'afspraak', a.id, a.name, a.phone, a.email, COALESCE(a.service, a.preferred_date), a.created_at,
             COALESCE(o.status,'nieuw'), a.reminder_sent
      FROM appointments a LEFT JOIN enquiry_overlay o ON o.entity='afspraak' AND o.entity_id=a.id
    `).all() as ReturnType<TimelineReaders["enquiries"]>,
    notesFor: (entity, entityId) => listEntryNotes(entity, entityId).map((n) => ({ entity, entity_id: entityId, note: n.note, created_at: n.created_at })),
    jobs: () => listServiceJobs().map((j) => ({ id: j.id, bike_id: j.bike_id ?? null, customer_name: j.customer_name ?? null, description: j.description ?? "", created_at: j.created_at })),
    invoices: () => db.prepare("SELECT job_id, customer_name, total_cents, invoice_number, issued_at, created_at FROM invoices").all() as ReturnType<TimelineReaders["invoices"]>,
    credits: () => db.prepare("SELECT job_id, number, posted_at FROM invoice_documents WHERE kind='credit'").all() as ReturnType<TimelineReaders["credits"]>,
  };
}

/** Chronological event list with links back to the authoritative record; all filtering above
 *  happened server-side — restricted data never reaches the client for roles without rights. */
function TimelineList({ events, lang }: { events: TimelineEvent[]; lang: "nl" | "en" }) {
  if (events.length === 0) return <p className="text-xs text-body/70">{t(lang, "timeline.empty")}</p>;
  return (
    <ul className="mt-2 space-y-1.5 border-l border-edge pl-3" data-testid="timeline-events">
      {events.map((e, i) => (
        <li key={`${e.kind}-${i}`} className="text-xs">
          <span className="text-body/70 mr-2">{fmtAt(e.at)}</span>
          <Link href={e.href} className="hover:text-volt underline decoration-edge">{t(lang, e.titleKey)}</Link>
          {e.summary && <span className="text-body ml-2">{e.summary}</span>}
          {e.restricted && <span className="text-body/50 ml-2">· {t(lang, "timeline.restrictedNote")}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * Issue #28 — unified enquiry pipeline over de bestaande inkoop/afpraak-rows.
 * filtering is server-driven via searchParams so the page stays a server component.
 */
export default async function CrmPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { username, role } = await requireAreaPage("customers");
  const lang = getAdminLang(username); // Issue #62 pattern: per-admin UI language
  const readers = dbTimelineReaders();
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const status = (query.status ?? "").trim();
  const enquiries = listEnquiries({ q: q || undefined, status: status || undefined });
  const exporting = status && ENQUIRY_STATUSES.includes(status as (typeof ENQUIRY_STATUSES)[number]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">{t(lang, "crm.title")}</h1>

      {/* Filter bar — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder={t(lang, "crm.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <select name="status" defaultValue={status} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm">
          <option value="">{t(lang, "crm.allStatuses")}</option>
          {ENQUIRY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">{t(lang, "crm.filter")}</button>
        {(q || status) && <Link href="/admin/crm" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">{t(lang, "crm.resetFilters")}</Link>}
      </form>

      {exporting && (
        <p data-testid="crm-filter-count" className="text-xs text-body -mt-3">
          {t(lang, "crm.filterActiveStatus").replace("{q}", status).replace("{shown}", String(enquiries.length)).replace("{total}", String(enquiries.length))}
        </p>
      )}

      {enquiries.length === 0 ? (
        <p className="text-sm text-body border border-dashed border-edge rounded-lg p-6">
          {t(lang, "crm.noEnquiries")}{(q || status) ? <> {t(lang, "crm.currentFilter")}.</> : "."} {t(lang, "crm.emptyHint")}
        </p>
      ) : (
        <ul className="space-y-3">
          {enquiries.map((e) => (
            <li key={`${e.source}-${e.id}`} data-testid={`enquiry-row-${e.source}-${e.id}`} className="border border-edge rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {e.name}{" "}
                    <span className="text-body font-normal text-xs uppercase tracking-wide border border-edge rounded px-1.5 py-0.5 ml-1">{e.source}</span>
                  </p>
                  <p className="text-sm text-body mt-0.5">{e.phone} · {e.email}</p>
                  {e.topic && <p className="text-sm text-body mt-0.5">{t(lang, "crm.topic")} {e.topic}</p>}
                  <p className="text-xs text-body mt-0.5">{t(lang, "crm.received")} {fmt(e.received_at)}{e.owner_username ? ` · ${t(lang, "crm.owner")} ${e.owner_username}` : ""}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {e.converted_to === "afspraak" && e.converted_id != null ? (
                    <p className="text-xs text-body border border-edge rounded px-2 py-1">
                      {t(lang, "crm.converted").replace("{id}", String(e.converted_id))}
                    </p>
                  ) : (
                    <ConfirmForm action={convertEnquiryAction} confirmMsg={t(lang, "crm.convertConfirm")}>
                      <button className="text-xs px-3 py-1.5 rounded-lg border border-edge hover:bg-volt/10">{t(lang, "crm.convert")}</button>
                    </ConfirmForm>
                  )}
                </div>
              </div>

              {/* Status transition + owner assignment — both server actions */}
              <div className="flex flex-wrap gap-3 items-end">
                <form action={setEnquiryStatusAction} className="flex gap-2 items-center">
                  <input type="hidden" name="entity" value={e.source} />
                  <input type="hidden" name="id" value={String(e.id)} />
                  <select name="status" defaultValue={e.status} className="text-sm border border-edge rounded-lg px-2 py-1.5 bg-ink">
                    {ENQUIRY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button className="text-xs px-3 py-1.5 rounded-lg bg-volt-action text-white font-semibold">{t(lang, "crm.changeStatus")}</button>
                </form>
                <form action={setEnquiryOwnerAction} className="flex gap-2 items-center">
                  <input type="hidden" name="entity" value={e.source} />
                  <input type="hidden" name="id" value={String(e.id)} />
                  <input name="owner" defaultValue={e.owner_username ?? ""} placeholder={t(lang, "crm.userPlaceholder")} className="text-sm border border-edge rounded-lg px-2 py-1.5 bg-ink w-40" />
                  <button className="text-xs px-3 py-1.5 rounded-lg border border-edge hover:border-volt/40">{t(lang, "crm.assign")}</button>
                </form>
              </div>

              {/* Issue #99: derived relationship timeline for this enquiry's customer.
                  Server-side, permission-filtered; links point at the original records. */}
              <details className="border-t border-edge pt-2">
                <summary className="cursor-pointer text-xs text-body/70 hover:text-volt select-none" data-testid={`timeline-toggle-${e.source}-${e.id}`}>
                  {t(lang, "timeline.cardTitle")} — {t(lang, "timeline.show")}
                </summary>
                <TimelineList events={collectCustomerTimeline(readers, { name: e.name, email: e.email, phone: e.phone }, role)} lang={lang} />
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}