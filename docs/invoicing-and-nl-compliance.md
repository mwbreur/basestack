# Invoicing & .nl Compliance

BaseStack implements immutable Dutch-compliant invoicing backed by a unified SQLite ledger (`lib/invoice-ledger.mjs`).

## Core Rules

- **Drafts track the work order.** Edit the job, save the draft, and review the concept printout before issuing.
- **Issuance freezes an immutable snapshot.** Invoice number, customer data, seller details, logo, line items, and totals are written to `invoice_documents`. Later edits to the work order never alter an already-issued printout.
- **Integer-cent VAT rounding.** Prices exclude VAT. BaseStack sums integer cents, then rounds VAT once on the subtotal to the nearest cent (halves rounded up).
- **Unique normalized numbering.** Invoice numbers are compared in normalized uppercase across both invoices and credit notes. Leave blank for automatic numbering.
- **Corrections use credit notes.** Reverse the exact saved amounts with a full credit note, then create a new work order for the replacement invoice. Both documents remain printable. A job with an issued invoice cannot be deleted.

## Upgrading & Legacy Migration

1. **Back up `data/motoschurink.db`** before upgrading.
2. Pre-existing invoices with an `issued_snapshot` are imported once into `invoice_documents`.
3. Older invoices without an issuance record remain drafts and reserve their numbers in `invoice_legacy`.
4. Unreadable snapshots or conflicting issued numbers halt migration for manual review — never discard historical data to bypass a conflict.
5. Keep both `invoice_documents` and `invoice_legacy` with the rest of the database during backups and restores.

For full operational notes, see [DEPLOY.md#invoice-snapshots](https://github.com/mwbreur/basestack/blob/main/DEPLOY.md#invoice-snapshots).
