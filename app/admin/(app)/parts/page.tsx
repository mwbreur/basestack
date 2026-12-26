import type { ReactNode } from "react";
import Link from "next/link";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { listCatalog, getAdminLang } from "@/lib/db";
import { addCatalogItemAction, updateCatalogItemAction, deleteCatalogItemAction } from "./actions";
import { EmptyState } from "@/components/ui";
import { fmtAmount } from "@/lib/format";
import { t } from "@/lib/admin-i18n";
import BuyVatField from "./BuyVatField";

export const metadata = { title: "Onderdelencatalogus — admin" };

/** One grid template shared by the column header and every row so columns never drift —
 *  tracks are fixed, and the link cell always renders (link or a muted dash). */
const GRID = "grid items-center gap-2 grid-cols-[minmax(9rem,1fr)_5.5rem_5.5rem_5.5rem_5.5rem_3.5rem_5.5rem_4.5rem]";
/** The link cell shows the site's own name (host without www) instead of a generic label —
 *  nr1motor.nl reads as "nr1motor.nl", not "Grosseur". Falls back to the label for junk URLs. */
const hostOf = (url: string): string => {
  try { return new URL(url).hostname.replace(/^www\./i, ""); } catch { return ""; }
};
/** Small category caption that sits on top of every form field. */
const Caption = ({ children }: { children: ReactNode }) => (
  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-body/60">{children}</span>
);

/** Voorraad → Onderdelencatalogus. Decoupled from Service (was a <details> block on the
 *  service list): articles carry purchase/stock metadata here, while the factuur flow
 *  (/admin/service/[id]) keeps selecting from — and linking back to — this catalog. */
export default async function PartsPage() {
  const { username } = await requireAreaPage("inventory");
  const lang = getAdminLang(username);
  const catalog = listCatalog();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-white">{t(lang, "parts.title")}</h1>
        <p className="text-sm text-body mt-1 max-w-prose">{t(lang, "parts.intro")}</p>
      </div>

      {/* add article — every field gets its category caption on top; fixed grid keeps widths stable */}
      <form action={addCatalogItemAction} className="rounded-xl border border-edge bg-panel p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block min-w-0">
          <Caption>{t(lang, "parts.labelName")}</Caption>
          <input name="name" required maxLength={120}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
        </label>
        <label className="block min-w-0">
          <Caption>{t(lang, "parts.labelSaleIncl")}</Caption>
          <input name="price" type="number" step="0.01" min="0" required
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
        </label>
        {/* Bought incl. or excl. btw? The checkbox flips which amount the field means. */}
        <BuyVatField labelExcl={t(lang, "parts.labelBuyExcl")} labelIncl={t(lang, "parts.labelBuyIncl")} checkboxLabel={t(lang, "parts.buyVatIncl")} />
        <label className="block min-w-0">
          <Caption>{t(lang, "parts.labelStock")}</Caption>
          <input name="stock_qty" type="number" min="0" step="1" defaultValue={0}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
        </label>
        <label className="block min-w-0 sm:col-span-2">
          <Caption>{t(lang, "parts.labelLink")}</Caption>
          <input name="wholesaler_url" type="url" maxLength={300}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
        </label>
        <label className="block min-w-0 sm:col-span-2">
          <Caption>{t(lang, "parts.labelNotitie")}</Caption>
          <input name="notitie" maxLength={2000}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
        </label>
        <div className="flex items-end sm:col-span-2 lg:col-start-4">
          <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "parts.add")}</button>
        </div>
      </form>

      {catalog.length === 0 ? (
        <EmptyState title={t(lang, "parts.empty")} />
      ) : (
        /* horizontal scroll on narrow screens keeps the fixed tracks intact — nothing shifts */
        <div className="overflow-x-auto space-y-1.5">
          <ul className="min-w-[47.75rem] space-y-1.5">
            <li className={`${GRID} px-3 text-[10px] font-semibold uppercase tracking-widest text-body/60`}>
              <span className="truncate">{t(lang, "parts.title")}</span>
              <span className="text-right">{t(lang, "parts.colSaleIncl")}</span>
              <span className="text-right">{t(lang, "parts.colSaleExcl")}</span>
              <span className="text-right">{t(lang, "parts.colBuyExcl")}</span>
              <span className="text-right">{t(lang, "parts.colBuyIncl")}</span>
              <span className="text-right">{t(lang, "parts.colStock")}</span>
              <span>{t(lang, "parts.wholesalerLink")}</span>
              <span />
            </li>
            {catalog.map((c) => (
              <li key={c.id} className="rounded-lg bg-panel/60 border border-edge px-3 py-1.5 space-y-1">
                {/* info row: fixed grid, the link slot is ALWAYS rendered so rows never drift */}
                <div className={`${GRID} text-xs`}>
                  <span className="text-white truncate" title={c.notitie || undefined}>{c.name}</span>
                  <span className="text-right text-volt whitespace-nowrap">{fmtAmount(c.price_cents)}</span>
                  <span className="text-right text-body whitespace-nowrap">{c.sale_price_excl_cents == null ? "—" : fmtAmount(c.sale_price_excl_cents)}</span>
                  <span className="text-right text-body whitespace-nowrap">{fmtAmount(c.buy_price_cents)}</span>
                  <span className="text-right text-body whitespace-nowrap">{c.buy_price_incl_cents == null ? "—" : fmtAmount(c.buy_price_incl_cents)}</span>
                  <span className={`text-right whitespace-nowrap ${c.stock_qty > 0 ? "text-white" : "text-body/50"}`}>{c.stock_qty}</span>
                  {c.wholesaler_url ? (
                    <a href={c.wholesaler_url} target="_blank" rel="noopener noreferrer"
                      title={c.wholesaler_url}
                      className="truncate rounded border border-volt/30 text-volt/80 hover:text-volt px-1 py-0.5 transition-colors text-center">
                      {hostOf(c.wholesaler_url) || t(lang, "parts.wholesalerLink")} ↗
                    </a>
                  ) : (
                    <span className="text-center text-body/40">—</span>
                  )}
                  <form action={deleteCatalogItemAction} className="text-right">
                    <input type="hidden" name="id" value={c.id} />
                    <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">{t(lang, "parts.delete")}</button>
                  </form>
                </div>
                <details>
                  <summary className="w-fit cursor-pointer select-none text-xs text-volt/80 hover:text-volt transition-colors">{t(lang, "parts.editSummary")}</summary>
                  <form action={updateCatalogItemAction} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 mt-1.5">
                    <input type="hidden" name="id" value={c.id} />
                    <label className="block min-w-0">
                      <Caption>{t(lang, "parts.labelName")}</Caption>
                      <input name="name" defaultValue={c.name} required maxLength={120}
                        className="w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                    </label>
                    <label className="block min-w-0">
                      <Caption>{t(lang, "parts.labelSaleIncl")}</Caption>
                      <input name="price" type="number" step="0.01" min="0" defaultValue={(c.price_cents / 100).toFixed(2)} required
                        className="w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                    </label>
                    {/* Prefill shows the amount as it was actually entered (incl. or excl.), and the
                        checkbox restores the stored direction so saving never reinterprets history. */}
                    <BuyVatField compact initialIncl={c.buy_vat_incl === 1}
                      labelExcl={t(lang, "parts.labelBuyExcl")} labelIncl={t(lang, "parts.labelBuyIncl")} checkboxLabel={t(lang, "parts.buyVatIncl")}
                      defaultValue={(((c.buy_vat_incl === 1 && c.buy_price_incl_cents != null) ? c.buy_price_incl_cents : c.buy_price_cents) / 100).toFixed(2)} />
                    <label className="block min-w-0">
                      <Caption>{t(lang, "parts.labelStock")}</Caption>
                      <input name="stock_qty" type="number" min="0" step="1" defaultValue={c.stock_qty}
                        className="w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                    </label>
                    <label className="block min-w-0 sm:col-span-2">
                      <Caption>{t(lang, "parts.labelLink")}</Caption>
                      <input name="wholesaler_url" type="url" maxLength={300} defaultValue={c.wholesaler_url}
                        className="w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                    </label>
                    <label className="block min-w-0 sm:col-span-2">
                      <Caption>{t(lang, "parts.labelNotitie")}</Caption>
                      <input name="notitie" defaultValue={c.notitie} maxLength={2000}
                        className="w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none" />
                    </label>
                    <div className="flex items-end sm:col-span-2 lg:col-start-4">
                      <button type="submit" className="text-xs px-2.5 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt hover:bg-volt/25 transition-colors">{t(lang, "parts.save")}</button>
                    </div>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* keep a path back to the invoice flow discoverable from here too */}
      <p className="text-xs text-body/60">
        <Link href="/admin/service" className="hover:text-volt transition-colors">{t(lang, "nav.service")}</Link>
      </p>
    </div>
  );
}