"use client";

import {useState} from "react";
import {groups} from "@/lib/bike-options";
import {inputCls} from "@/lib/ui";

export function BikeOptions({initial,lang}:{initial:string[];lang:"nl"|"en"}) {
  const nl = lang==="nl";
  const [selected,setSelected] = useState(initial);
  const [query,setQuery] = useState("");
  const items = groups.flatMap(g=>g.items);
  const label = (item:typeof items[number])=>item[nl ? 1 : 2];
  const toggle = (id:string)=>setSelected(prev=>prev.includes(id) ? prev.filter(k=>k!==id) : [...prev,id]);
  const normalize = (s:string)=>s.toLowerCase().replace(/[\s-]/g,"");
  const matches = groups.map(g=>({...g,items:g.items.filter(([,a,b])=>
    [a,b].some(name=>normalize(name).includes(normalize(query))))})).filter(g=>g.items.length);
  return (
    <section aria-labelledby="bike-options" className="space-y-3 rounded-xl border border-edge bg-panel/40 p-4">
      <input type="hidden" name="options_present" value="1"/>
      {selected.map(id=><input key={id} type="hidden" name="bike_option" value={id}/>)}
      <div className="flex items-center justify-between gap-2">
        <h2 id="bike-options" className="font-semibold">{nl?"Opties":"Options"}</h2>
        <span aria-live="polite" className="text-sm text-body">{selected.length} {nl?"geselecteerd":"selected"}</span>
      </div>
      {selected.length>0 && <div className="flex flex-wrap gap-2">
        {items.filter(([id])=>selected.includes(id)).map(item=>
          <button type="button" className="rounded-full border border-volt/30 bg-volt/10 px-3 py-1.5 text-sm text-volt"
            key={item[0]} aria-label={(nl?"Verwijderen: ":"Remove: ")+label(item)} onClick={()=>toggle(item[0])}>
            {label(item)} <span aria-hidden="true">×</span>
          </button>)}
      </div>}
      <details className="space-y-3">
        <summary className={inputCls+" cursor-pointer text-sm"}>{nl?"Opties kiezen":"Select options"}</summary>
      <p className="text-sm text-body">{nl?"Aangevinkte opties zijn na het opslaan zichtbaar op de openbare motorpagina.":"Checked options appear on the public motorcycle page after saving."}</p>
      <input type="search" className={inputCls} aria-label={nl?"Opties zoeken":"Search options"}
        placeholder={nl?"Zoek bijvoorbeeld ABS of handvatverwarming":"Search for ABS or heated grips"}
        value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/>
      <div className="max-h-[28rem] space-y-4 overflow-y-auto rounded-xl border border-edge bg-ink p-3">
        {!matches.length && <p className="text-sm text-body">{nl?"Geen opties gevonden":"No matching options"}</p>}
        {matches.map(g=><fieldset key={g.en}>
          <legend className="mb-1 text-sm font-semibold text-volt">{g[lang]}</legend>
          <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map(item=><label key={item[0]} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-panel">
              <input type="checkbox" className="size-4 shrink-0 accent-volt" checked={selected.includes(item[0])} onChange={()=>toggle(item[0])}/>
              {label(item)}
            </label>)}
          </div>
        </fieldset>)}
      </div>
      </details>
    </section>
  );
}
