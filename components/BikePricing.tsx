"use client";

import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { dialogCls, inputCls } from "@/lib/ui";

type Cost = { description: string; cents: number; partId:number|null; qty:number; pending:number };
type Part = {id:number; name:string; cents:number; stock:number; url:string; askPrice:boolean; askDescription:boolean};
type Labels = Record<"fromStock"|"orderSupplier"|"pendingOrder"|"supplierLink"|"localOrder"|"source"|"catalogPart"|"manualCost"|"stock"|"quantity"|"unitCost"|"shortage"|"stockHint"|"purchase" | "sale" | "profit" | "costs" | "add" | "remove" | "amount" | "description" | "hint" | "private", string>;
const cents = (v: string) => v === "" ? null : Math.round(Number(v) * 100);
const euros = (v: number | null) => v === null ? "" : (v / 100).toFixed(2);

export function BikePricing({ labels, sale = null, purchase = null, costs = [], lang, currency, parts, inventory, version }: {
  version:string; parts:Part[]; inventory:boolean; labels: Labels; sale?: number | null; purchase?: number | null; costs?: Cost[]; lang: string; currency: string;
}) {
  const nextId = useRef(costs.length);
  const [rows, setRows] = useState(() => costs.map((c, id) => ({ id, description: c.description, amount: euros(c.cents), partId:c.partId, qty:String(c.qty), order:!!c.pending })));
  const [pending,setPending] = useState<{row:number; part:Part; supplier?:boolean} | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (pending) dialog.current?.showModal(); }, [pending]);
  const available = new Map(parts.map(p => [p.id, p.stock]));
  for (const c of costs) if (c.partId && !c.pending) available.set(c.partId,(available.get(c.partId) ?? 0)+c.qty);
  const requested = new Map<number,number>();
  for (const r of rows) if (r.partId && !r.order) requested.set(r.partId,(requested.get(r.partId) ?? 0)+Number(r.qty));
  const free = pending ? (available.get(pending.part.id) ?? 0) - (requested.get(pending.part.id) ?? 0) : 0;
  const supplier = pending?.supplier ?? (free < 1);
  function link(id:number, part?:Part, description=part?.name ?? "", amount=part ? euros(part.cents) : "", order=false, qty="1") {
    changeCosts(rows.map(r => r.id !== id ? r : {...r, partId:part?.id ?? null, description, amount, qty, order}));
  }
  const [buy, setBuy] = useState(euros(purchase));
  const [price, setPrice] = useState(euros(sale));
  const [target, setTarget] = useState<string | null>(null);
  const total = rows.reduce((sum, r) => sum + (cents(r.amount) ?? 0) * Number(r.qty), 0);
  const paid = cents(buy);
  const selling = cents(price);
  const profit = target ?? euros(paid === null || selling === null ? null : selling - paid - total);
  function calculatePrice(p: string, goal: string) {
    const base = cents(p), margin = cents(goal);
    if (base !== null && margin !== null) setPrice(euros(base + margin + total));
  }
  function changeCosts(updated: typeof rows) {
    setRows(updated);
    if (paid !== null && selling !== null) setTarget(null);
  }
  const money = { type: "number", step: "0.01", inputMode: "decimal", className: inputCls, placeholder: "0.00" } as const;
  return (
    <section className="space-y-4 rounded-xl border border-edge bg-panel/40 p-4">
      {inventory && <input type="hidden" name="costs_present" value="1" />}
      <input type="hidden" name="cost_version" value={version} />
      <div className="grid gap-3 md:grid-cols-3">
        <label className="min-w-0 text-sm"><span className="text-body">{labels.purchase} ({currency})</span>
          <input {...money} name="purchase_price_eur" required={!!target} min={0} max={5000000} value={buy}
            onChange={e => { setBuy(e.target.value); if (target !== null) calculatePrice(e.target.value, target); }} /></label>
        <label className="min-w-0 text-sm"><span className="text-body">{labels.sale.replace("€", currency)}</span>
          <input {...money} required name="price_eur" min={50} max={5000000} value={price}
            onChange={e => { setPrice(e.target.value); setTarget(null); }} /></label>
        <label className="min-w-0 text-sm"><span className={Number(profit) < 0 ? "text-red-400" : "text-volt"}>{labels.profit} ({currency})</span>
          <input {...money} name="potential_profit" value={profit}
            onChange={e => { setTarget(e.target.value); calculatePrice(buy, e.target.value); }}
            onBlur={() => { if (target === "") setTarget(null); }} /></label>
      </div>
      <p className="text-xs text-body">{labels.hint}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3">
        <span className="text-sm font-semibold" aria-live="polite">{labels.costs} · {new Intl.NumberFormat(lang === "en" ? "en-GB" : "nl-NL", {style:"currency",currency}).format(total/100)}</span>
        {inventory && <button type="button" className="rounded-lg bg-volt/10 px-3 py-2 text-sm font-semibold text-volt hover:bg-volt/20"
          onClick={() => setRows([...rows, { id: nextId.current++, description: "", amount: "", partId:null, qty:"1", order:false }])}>+ {labels.add}</button>}
      </div>
      {inventory && rows.length > 0 && <p className="text-xs text-body">{labels.stockHint}</p>}
      {rows.map((r,i) => {
        const limit = r.partId ? available.get(r.partId) ?? 0 : 0;
        const url = parts.find(p => p.id===r.partId)?.url;
        const excess = inventory && !r.order && r.partId !== null && (requested.get(r.partId) ?? 0) > limit;
        return (
          <fieldset key={r.id} disabled={!inventory} className="min-w-0 space-y-3 rounded-xl border border-edge p-3">
            <div className="flex items-center gap-2">
              {inventory && <label className="min-w-0 flex-1 text-sm text-body">{labels.catalogPart} {i+1}
                <select className={inputCls} name="cost_part_id" value={r.partId ?? ""} onChange={e => {
                  const part = parts.find(p => p.id === Number(e.target.value));
                  if (part) setPending({row:r.id,part});
                  else link(r.id,part);
                }}>
                  <option value="">{labels.manualCost}</option>
                  {parts.map(p => <option key={p.id} value={p.id}>{p.name} · {labels.stock}: {p.stock}</option>)}
                </select>
              </label>}
              {inventory && <button type="button" className="mt-4 rounded-lg px-3 py-2 text-xl text-body hover:text-red-400" aria-label={labels.remove+" "+(i+1)}
                onClick={() => changeCosts(rows.filter(x => x !== r))}>×</button>}
            </div>
            {r.partId ? <label className="block text-sm text-body">{labels.source}
              <select name="cost_source" className={inputCls} value={r.order ? "supplier":"stock"}
                onChange={e=>setRows(rows.map(x=>x===r ? {...x,order:e.target.value==="supplier"} : x))}>
                <option value="stock">{labels.fromStock}</option>
                <option value="supplier">{labels.orderSupplier}</option>
              </select>
            </label> : <input name="cost_source" type="hidden" value="stock" />}
            {r.order && <div className="space-y-1 rounded-lg bg-amber-400/10 p-3 text-sm text-amber-200">
              <strong>{labels.pendingOrder}</strong>
              <p>{labels.localOrder}</p>
              {inventory && <div className="flex flex-wrap gap-4">
                {url && /^https?:\/\//i.test(url) && <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{labels.supplierLink} ↗</a>}
                <Link className="underline" href="/admin/parts#orders">{lang==="en"?"Orders":"Bestellingen"}</Link>
              </div>}
            </div>}
            <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
              <label className="col-span-3 min-w-0 text-sm text-body">{labels.description}
                <input className={inputCls} name="cost_description" required={!!r.partId} maxLength={160} value={r.description}
                  onChange={e => setRows(rows.map(x => x === r ? {...x, description:e.target.value} : x))} /></label>
              <label className="min-w-0 text-sm text-body">{labels.quantity}
                <input type="number" className={inputCls} name="cost_qty" required min={1} max={inventory && r.partId && !r.order ? Math.max(0,limit-(requested.get(r.partId)??0)+Number(r.qty)) : 999999} step={1} value={r.qty}
                  onChange={e => changeCosts(rows.map(x => x === r ? {...x,qty:e.target.value} : x))} /></label>
              <label className="col-span-2 min-w-0 text-sm text-body">{r.partId ? labels.unitCost : labels.amount} ({currency})
                <input {...money} name="cost_amount" required={!!r.partId || !!r.description.trim()} min={0} max={5000000} value={r.amount}
                  onChange={e => changeCosts(rows.map(x => x === r ? {...x, amount:e.target.value} : x))} /></label>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              {inventory && r.partId && <span className={excess ? "text-red-400" : "text-body"} role="status">{labels.shortage}: {limit}</span>}
              <strong className="ml-auto">{new Intl.NumberFormat(lang==="en"?"en-GB":"nl-NL",{style:"currency",currency}).format((cents(r.amount)??0)*Number(r.qty)/100)}</strong>
            </div>
          </fieldset>
        );
      })}
      {pending && createPortal(
        <dialog ref={dialog} className={dialogCls} onCancel={()=>setPending(null)} aria-labelledby="cost-part-title">
          <form className="space-y-4" onSubmit={e=>{
            e.preventDefault(); e.stopPropagation();
            const data=new FormData(e.currentTarget);
            link(pending.row,pending.part,String(data.get("description") ?? pending.part.name).trim(),String(data.get("amount") ?? euros(pending.part.cents)),supplier,String(data.get("quantity")));
            setPending(null);
          }}>
            <h2 className="text-lg font-semibold" id="cost-part-title">{pending.part.name}</h2>
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-2 text-body">{labels.source}</legend>
              <label className="flex items-center gap-2 rounded-lg border border-edge p-3">
                <input type="radio" name="source" value="stock" required disabled={free<1} checked={!supplier} onChange={()=>setPending({...pending,supplier:false})} />
                {labels.fromStock} ({Math.max(0, free)})
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-edge p-3">
                <input type="radio" name="source" value="supplier" required checked={supplier} onChange={()=>setPending({...pending,supplier:true})} />
                {labels.orderSupplier}
              </label>
              <p className="text-xs text-body">{labels.localOrder}</p>
            </fieldset>
            <label className="block space-y-1 text-sm">
              <span>{labels.quantity} *</span>
              <input className={inputCls} type="number" inputMode="numeric" name="quantity"
                required min={1} step={1} max={supplier ? 999999 : Math.min(free, 999999)} />
            </label>
            {!pending.part.askPrice && <p className="text-sm">{labels.unitCost}: {currency} {euros(pending.part.cents)}</p>}
            {pending.part.askPrice && <label className="block text-sm">{labels.unitCost} ({currency})
              <input {...money} required min={0} max={5000000} name="amount" defaultValue={pending.part.cents ? euros(pending.part.cents) : ""} /></label>}
            {pending.part.askDescription && <label className="block text-sm">{labels.description}
              <input className={inputCls} name="description" required pattern=".*\S.*" maxLength={160} /></label>}
            <div className="flex justify-end gap-3">
              <button type="button" onClick={()=>setPending(null)}>{lang==="en"?"Cancel":"Annuleren"}</button>
              <button type="submit" className="rounded-lg bg-volt-action px-4 py-2 text-white">{lang==="en"?"Confirm":"Bevestigen"}</button>
            </div>
          </form>
        </dialog>,document.body)}
      <p className="text-xs text-body">{labels.private}</p>
    </section>
  );
}
