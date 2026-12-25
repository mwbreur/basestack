import Link from "next/link";
import { requireAreaPage } from "@/lib/auth";
import { ENQUIRY_STATUSES, listEnquiries } from "@/lib/db";
import { convertEnquiryAction, setEnquiryOwnerAction, setEnquiryStatusAction } from "./actions";
import { ConfirmForm } from "@/components/ConfirmForm";

export const metadata = { title: "CRM — aanvragen" };

const fmt = (s: number) => new Date(s * 1000).toLocaleDateString("nl-NL");

/**
 * Issue #28 — unified enquiry pipeline over de bestaande inkoop/afpraak-rows.
 * filtering is server-driven via searchParams so the page stays a server component.
 */
export default async function CrmPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireAreaPage("customers");
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const status = (query.status ?? "").trim();
  const enquiries = listEnquiries({ q: q || undefined, status: status || undefined });
  const exporting = status && ENQUIRY_STATUSES.includes(status as (typeof ENQUIRY_STATUSES)[number]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl md:text-3xl font-bold">Aanvragen</h1>

      {/* Filter bar — GET so the server component re-renders with new params */}
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={q} placeholder="Zoek naam / telefoon / e-mail / kenteken…" className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        <select name="status" defaultValue={status} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm">
          <option value="">— Alle statuses —</option>
          {ENQUIRY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="px-4 py-2 rounded-lg bg-volt-action text-white text-sm font-semibold">Filter</button>
        {(q || status) && <Link href="/admin/crm" className="px-4 py-2 rounded-lg border border-edge text-sm text-body">Herstel filters</Link>}
      </form>

      {exporting && (
        <p data-testid="crm-filter-count" className="text-xs text-body -mt-3">
          Filter actief: alleen &ldquo;{status}&rdquo; — {enquiries.length} van {enquiries.length} getoond
        </p>
      )}

      {enquiries.length === 0 ? (
        <p className="text-sm text-body border border-dashed border-edge rounded-lg p-6">
          Geen aanvragen {(q || status) && "voor het huidige filter"}. Pas de zoekterm of het filter aan, of wacht op nieuwe submissions via de publieke form.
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
                  {e.topic && <p className="text-sm text-body mt-0.5">Onderwerp: {e.topic}</p>}
                  <p className="text-xs text-body mt-0.5">Binnenkomst: {fmt(e.received_at)}{e.owner_username ? ` · Eigenaar: ${e.owner_username}` : ""}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {e.converted_to === "afspraak" && e.converted_id != null ? (
                    <p className="text-xs text-body border border-edge rounded px-2 py-1">
                      Geconverteerd → afspraak#{e.converted_id}
                    </p>
                  ) : (
                    <ConfirmForm action={convertEnquiryAction} confirmMsg="Omzetten naar afspraak? Contactgegevens en onderwerp worden overgenomen, zonder opnieuw in te voeren.">
                      <button className="text-xs px-3 py-1.5 rounded-lg border border-edge hover:bg-volt/10">Converteer</button>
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
                  <button className="text-xs px-3 py-1.5 rounded-lg bg-volt-action text-white font-semibold">Wijzig status</button>
                </form>
                <form action={setEnquiryOwnerAction} className="flex gap-2 items-center">
                  <input type="hidden" name="entity" value={e.source} />
                  <input type="hidden" name="id" value={String(e.id)} />
                  <input name="owner" defaultValue={e.owner_username ?? ""} placeholder="gebruiker" className="text-sm border border-edge rounded-lg px-2 py-1.5 bg-ink w-40" />
                  <button className="text-xs px-3 py-1.5 rounded-lg border border-edge hover:border-volt/40">Wijs toe</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}