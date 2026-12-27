/** Issue #99 — derived customer & motorcycle relationship timelines.
 *
 * One coherent history per customer and per bike, assembled ENTIRELY from existing
 * records (enquiries/afspraken + entry notes, service jobs, invoices/credit documents).
 * No table is created or written — this module derives, it never duplicates a
 * source-of-truth. Deliberately free of any import from ./db and of any Next runtime:
 * every rule below is unit-testable with injected read callbacks (the same injection
 * pattern as resolveStorefrontFx in lib/storefront-playground.ts), so
 * scripts/test-timeline.mjs needs neither server nor database.
 *
 * Permission model (lib/permissions.ts, deny-by-default):
 *   - an event whose primary area the role does not hold at all is DROPPED —
 *     the linked record would be unreachable anyway (e.g. sales has no "jobs" area,
 *     so workshop jobs never appear on their timelines).
 *   - personal customer details (e-mail, phone, address, kenteken) additionally
 *     require the "customers" area; when missing they are stripped from the summary
 *     and the event is flagged restricted:true (appointment/note events remain for
 *     roles like mechanic that hold "appointments" but not "customers").
 *   - financial details (amounts, document numbers) require the "invoices" area.
 *     Roles holding "jobs" but not "invoices" (mechanic) still see that an invoice
 *     exists — with amounts/numbers stripped and restricted:true — because they can
 *     open the job page; roles with neither are shown nothing at all.
 *
 * Auditability is deferred (issue note): every event points back at its authoritative
 * record via `href`, so the timeline itself introduces no mutable copy to audit.
 *
 * Kinds not derivable from existing records (deferred, would need schema work):
 *   - quotes and payments have no table in this codebase; credit notes ARE derivable
 *     from invoice_documents (kind='credit'). Reminder sends carry no timestamp
 *     (appointments.reminder_sent is a flag), so reminders surface as a suffix on the
 *     appointment summary instead of a fake-timestamped event.
 */

import { hasPerm } from "./permissions";

export type TimelineEventKind = "enquiry" | "appointment" | "note" | "job" | "invoice" | "credit_note";

/** One derived history entry. `titleKey` is an admin-i18n key ("timeline.event.<kind>");
 * new keys ship in /tmp/i18n-add-99.json pending merge into lib/admin-i18n.ts. */
export interface TimelineEvent {
  kind: TimelineEventKind;
  /** ISO-8601 timestamp of the underlying record event. */
  at: string;
  titleKey: string;
  /** Admin link to the authoritative record (never a copy). */
  href: string;
  /** Optional detail line; stripped entirely for roles without the relevant right. */
  summary?: string;
  /** True when sensitive details were removed for this role (event still shown). */
  restricted?: boolean;
}

/* ── injected read callbacks (row shapes mirror lib/db.ts, structurally typed) ─────── */

export interface TimelineEnquiryRow {
  source: "inkoop" | "afspraak";
  id: number;
  name: string;
  phone: string;
  email: string;
  /** inkoop: kenteken (private identifier — gated); afspraak: preferred_date. */
  topic?: string | null;
  received_at: number; // epoch seconds
  status?: string | null;
  /** afspraak-only: 1 when a reminder was sent (flag, no timestamp). */
  reminder_sent?: number | null;
}
export interface TimelineNoteRow { entity: "inkoop" | "afspraak"; entity_id: number; note: string; created_at: number }
export interface TimelineJobRow { id: number; bike_id: number | null; customer_name: string | null; description: string; created_at: number }
export interface TimelineInvoiceRow { job_id: number; customer_name: string | null; total_cents: number; invoice_number: string | null; issued_at: number | null; created_at: number }
export interface TimelineCreditRow { job_id: number; number: string | null; posted_at: number }

/** All reads are injected — this module never touches lib/db.ts itself. */
export interface TimelineReaders {
  enquiries(): TimelineEnquiryRow[];
  notesFor(entity: "inkoop" | "afspraak", entityId: number): TimelineNoteRow[];
  jobs(): TimelineJobRow[];
  invoices(): TimelineInvoiceRow[];
  /** Posted credit documents (invoice_documents WHERE kind='credit'). */
  credits(): TimelineCreditRow[];
}

/** The identity a customer timeline is collected for — there is no customers table,
 * so a person is matched across records by e-mail, phone or normalized name. */
export interface TimelineIdentity { name?: string | null; email?: string | null; phone?: string | null }

/* ── pure helpers ──────────────────────────────────────────────────────────────────── */

const normEmail = (v: unknown): string => String(v ?? "").trim().toLowerCase();
const normPhone = (v: unknown): string => String(v ?? "").replace(/\D+/g, "");
const normName = (v: unknown): string => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const iso = (epochSeconds: number): string => new Date(Number(epochSeconds) * 1000).toISOString();

/** Neutral money format — Intl directly, no lib/format (which reads settings via db). */
export function formatAmount(cents: number): string {
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(Math.round(Number(cents) || 0) / 100);
}

/** True when a record row belongs to the given identity. E-mail wins on exact match;
* phone needs ≥7 digits to avoid noise; name matches on the normalized full string. */
export function matchesIdentity(row: { name?: string | null; email?: string | null; phone?: string | null }, id: TimelineIdentity): boolean {
  const email = normEmail(id.email);
  if (email && normEmail(row.email) === email) return true;
  const phone = normPhone(id.phone);
  if (phone.length >= 7 && normPhone(row.phone) === phone) return true;
  // Issue #104: a name alone is NOT an identity key when stronger identifiers on both
  // sides conflict — two unrelated people who happen to share a name must never have
  // their enquiries/notes merged into one timeline. When one side lacks the field
  // there is nothing to conflict with, so the name still decides (legitimate
  // cross-source matches — e.g. invoice rows that carry no contact data — stay discoverable).
  const rowEmail = normEmail(row.email);
  if (email && rowEmail && rowEmail !== email) return false;
  const rowPhone = normPhone(row.phone);
  if (phone.length >= 7 && rowPhone.length >= 7 && rowPhone !== phone) return false;
  const name = normName(id.name);
  if (name && normName(row.name) === name) return true;
  return false;
}

const enc = (s: string): string => encodeURIComponent(s);

/** CRM is the authoritative view for enquiry/afspraak rows (no per-row detail page). */
function enquiryHref(row: TimelineEnquiryRow): string {
  const anchor = normEmail(row.email) || normName(row.name) || String(row.id);
  return `/admin/crm?q=${enc(anchor)}`;
}

/** Shared derivation for the enquiry/afspraak + note families, used by BOTH collectors. */
function collectEnquiryAndNoteEvents(readers: TimelineReaders, role: string | null, matches: (row: TimelineEnquiryRow) => boolean): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const canCustomers = hasPerm(role, "customers");
  const canAppointments = hasPerm(role, "appointments");
  for (const row of readers.enquiries()) {
    if (!matches(row)) continue;
    const isAfspraak = row.source === "afspraak";
    // Primary area: inkoop enquiries live in the CRM/customers area, afspraken in scheduling.
    if (isAfspraak ? !canAppointments : !canCustomers) continue;

    const summaryParts: string[] = [];
    if (isAfspraak) {
      if (row.topic) summaryParts.push(`Datum: ${row.topic}`);
      if (Number(row.reminder_sent ?? 0) === 1) summaryParts.push("Herinnering verstuurd"); // reminder flag — no separate timestamp exists
    } else if (row.topic) {
      summaryParts.push(`Kenteken: ${row.topic}`); // inkoop topic IS the kenteken — a private identifier
    }
    if (!isAfspraak && row.status) summaryParts.push(`Status: ${row.status}`);
    // Personal contact details require the customers area (mechanic holds appointments only).
    let restricted = false;
    if (!canCustomers) {
      restricted = true; // e-mail/phone/kenteken stripped — event kept, details hidden
    } else {
      const contact = [row.phone, normEmail(row.email)].filter(Boolean).join(" · ");
      if (contact) summaryParts.push(contact);
    }

    // The CRM anchor embeds e-mail/name — only allowed with the customers right;
    // restricted roles get the plain list page so no contact detail leaks via URL.
    const baseHref = canCustomers ? enquiryHref(row) : isAfspraak ? "/admin/afspraken" : "/admin/crm";
    events.push({
      kind: isAfspraak ? "appointment" : "enquiry",
      at: iso(row.received_at),
      titleKey: `timeline.event.${isAfspraak ? "appointment" : "enquiry"}`,
      href: baseHref,
      summary: summaryParts.length ? summaryParts.join(" · ") : undefined,
      ...(restricted ? { restricted: true } : {}),
    });

    // Follow-up notes attached to this record — same area gating as the parent row.
    for (const n of readers.notesFor(row.source, row.id)) {
      if (isAfspraak ? !canAppointments : !canCustomers) continue;
      events.push({
        kind: "note",
        at: iso(n.created_at),
        titleKey: "timeline.event.note",
        href: baseHref,
        // Note text is free-form customer content — only shown with the customers right.
        summary: canCustomers ? n.note.slice(0, 300) : undefined,
        ...(canCustomers ? {} : { restricted: true }),
      });
    }
  }
  return events;
}

/** Shared derivation for job + invoice/credit families over a set of jobs. */
function collectJobAndDocumentEvents(readers: TimelineReaders, role: string | null, jobIds: Set<number>): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const canJobs = hasPerm(role, "jobs");
  const canInvoices = hasPerm(role, "invoices");

  if (canJobs) {
    for (const j of readers.jobs()) {
      if (!jobIds.has(j.id)) continue;
      events.push({
        kind: "job",
        at: iso(j.created_at),
        titleKey: "timeline.event.job",
        href: `/admin/service/${j.id}`,
        summary: j.description ? j.description.slice(0, 300) : undefined,
      });
    }
  }

  // Invoices/credits belong to a job; roles with "invoices" (or "jobs") see them.
  // Amounts & document numbers additionally require "invoices" — mechanics get a
  // stripped, restricted event because they can still open the job page.
  const showDocuments = canInvoices || canJobs;
  if (showDocuments) {
    for (const inv of readers.invoices()) {
      if (!jobIds.has(inv.job_id)) continue;
      const at = inv.issued_at ?? inv.created_at;
      events.push({
        kind: "invoice",
        at: iso(at),
        titleKey: "timeline.event.invoice",
        href: `/admin/service/${inv.job_id}/factuur`,
        ...(canInvoices
          ? { summary: `${formatAmount(inv.total_cents)}${inv.invoice_number ? ` · ${inv.invoice_number}` : ""}` }
          : { restricted: true }),
      });
    }
    for (const c of readers.credits()) {
      if (!jobIds.has(c.job_id)) continue;
      events.push({
        kind: "credit_note",
        at: iso(c.posted_at),
        titleKey: "timeline.event.credit_note",
        href: `/admin/service/${c.job_id}/factuur?credit=1`,
        ...(canInvoices
          ? { summary: c.number ?? undefined }
          : { restricted: true }),
      });
    }
  }
  return events;
}

/** Chronological sort (oldest first) with a stable kind/id-free fallback on timestamp. */
function chronological(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/* ── public collectors ─────────────────────────────────────────────────────────────── */

/**
 * Full history for one customer, derived from every record that names/matches them:
 * enquiries & afspraken (+ their notes), workshop jobs under their name, and the
 * invoices/credit documents of those jobs. Pure — inject `readers`, pass the role.
 */
export function collectCustomerTimeline(readers: TimelineReaders, identity: TimelineIdentity, role: string | null | undefined): TimelineEvent[] {
  const events = collectEnquiryAndNoteEvents(readers, role ?? null, (row) => matchesIdentity(row, identity));

  // Jobs recorded under the customer's name (service_jobs.customer_name is free text).
  const jobIds = new Set<number>();
  if (hasPerm(role ?? null, "jobs")) {
    for (const j of readers.jobs()) {
      if (identity.name && normName(j.customer_name) === normName(identity.name)) jobIds.add(j.id);
    }
  }
  // Invoices may carry their own customer_name even when the job row doesn't.
  const invJobIds = new Set<number>();
  for (const inv of readers.invoices()) {
    if (matchesIdentity({ name: inv.customer_name, email: null, phone: null }, identity)) invJobIds.add(inv.job_id);
  }
  for (const id of invJobIds) jobIds.add(id);

  return chronological([...events, ...collectJobAndDocumentEvents(readers, role ?? null, jobIds)]);
}

/**
 * Full history for one motorcycle: workshop jobs on the bike, their invoices/credit
 * documents, and trade-in (inkoop) enquiries naming the bike's kenteken. Pure —
 * inject `readers`, pass the role and optionally the bike's kenteken for matching.
 */
export function collectBikeTimeline(readers: TimelineReaders, bikeId: number, role: string | null | undefined, opts: { kenteken?: string | null } = {}): TimelineEvent[] {
  const jobIds = new Set<number>();
  if (hasPerm(role ?? null, "jobs")) {
    for (const j of readers.jobs()) if (j.bike_id === bikeId) jobIds.add(j.id);
  }
  // Without the "jobs" area a role cannot resolve which jobs belong to this bike, so no
  // job/document events are derived for them (deny-by-default).
  const events = collectJobAndDocumentEvents(readers, role ?? null, jobIds);

  // Trade-in enquiries whose kenteken matches this bike (private identifier → customers area only).
  const kenteken = String(opts.kenteken ?? "").trim().toUpperCase();
  if (kenteken && hasPerm(role ?? null, "customers")) {
    for (const row of readers.enquiries()) {
      if (row.source !== "inkoop") continue;
      if (String(row.topic ?? "").trim().toUpperCase() !== kenteken) continue;
      events.push({
        kind: "enquiry",
        at: iso(row.received_at),
        titleKey: "timeline.event.enquiry",
        href: enquiryHref(row),
        summary: `Inkoop · kenteken ${row.topic}`,
      });
    }
  }
  return chronological(events);
}