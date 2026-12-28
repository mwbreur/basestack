"use client";

import { useEffect, useRef, useState } from "react";
import { dialogInputCls, dialogCls } from "@/lib/ui";
import { createPortal } from "react-dom";

type Part = {id:number; name:string; price:string; askPrice:boolean; askDescription:boolean};
type Labels = Record<"choose"|"price"|"description"|"confirm"|"cancel"|"edit"|"hint"|"variable", string>;
type Entry = {id:number; price:string; description:string};


export function PartPicker({options, labels}: {options:Part[]; labels:Labels}) {
  const selector = useRef<HTMLSelectElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [pending, setPending] = useState<Part | null>(null);
  const selected = options.find(p => p.id === entry?.id);
  useEffect(() => {
    const form = selector.current?.form;
    const reset = () => { setEntry(null); setPending(null); };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  useEffect(() => {
    if (pending) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [pending]);

  function close() {
    dialog.current?.close();
    setPending(null);
    selector.current?.focus();
  }

  return <>
    <select ref={selector} name="part_id" required aria-label={labels.choose} className={dialogInputCls}
      value={pending?.id ?? entry?.id ?? ""}
      onChange={e => {
        const part = options.find(p => p.id === Number(e.target.value));
        if (part && (part.askPrice || part.askDescription)) setPending(part);
        else setEntry(part ? {id:part.id,price:"",description:""} : null);
      }}>
      <option value="">{labels.choose}</option>
      {options.map(p => <option key={p.id} value={p.id}>{p.name} — {p.askPrice ? labels.variable : p.price}</option>)}
    </select>
    {selected && entry && (selected.askPrice || selected.askDescription) &&
      <div className="flex items-center justify-between gap-2 rounded-lg bg-ink px-3 py-2 text-sm">
        <input type="hidden" name="part_price" value={entry.price} />
        <input type="hidden" name="part_description" value={entry.description} />
        <span className="min-w-0 break-words">{[entry.description,entry.price && labels.price+" "+entry.price].filter(Boolean).join(" · ")}</span>
        <button type="button" className="shrink-0 text-volt" onClick={() => setPending(selected)}>{labels.edit}</button>
      </div>}
    {pending && createPortal(
      <dialog ref={dialog} aria-labelledby="part-prompt-title" onCancel={e => {e.preventDefault(); close();}}
        className={dialogCls}>
        <form className="space-y-4" onSubmit={e => {
          e.preventDefault();
          e.stopPropagation();
          const data = new FormData(e.currentTarget);
          setEntry({id:pending.id,price:String(data.get("price") ?? ""),description:String(data.get("description") ?? "").trim()});
          close();
        }}>
          <div>
            <h2 id="part-prompt-title" className="break-words text-lg font-bold">{pending.name}</h2>
            <p className="text-sm text-body">{labels.hint}</p>
          </div>
          {pending.askPrice && <label className="block space-y-1 text-sm">{labels.price}
            <input name="price" className={dialogInputCls} type="number" step="0.01" min="0" required inputMode="decimal"
              defaultValue={entry?.id === pending.id ? entry.price : ""} />
          </label>}
          {pending.askDescription && <label className="block space-y-1 text-sm">{labels.description}
            <input name="description" className={dialogInputCls} maxLength={200} required pattern=".*\S.*"
              defaultValue={entry?.id === pending.id ? entry.description : ""} />
          </label>}
          <div className="flex flex-wrap justify-end gap-3 text-sm">
            <button type="button" onClick={close} className="rounded-lg border border-edge px-4 py-2">{labels.cancel}</button>
            <button type="submit" className="rounded-lg bg-volt-action px-4 py-2 font-semibold text-white">{labels.confirm}</button>
          </div>
        </form>
      </dialog>,document.body)}
  </>;
}
