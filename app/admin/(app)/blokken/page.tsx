import { BLOCK_KINDS, listAllBlocks } from "@/lib/db";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { mediaUrl } from "@/lib/urls";
import { addBlockAction, editBlockAction, removeBlockAction, toggleBlockAction } from "./actions";
import { Badge, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic"; // blocks must appear/hide immediately after admin edits

const KIND_LABEL: Record<string, string> = {
  gallery: "Foto\u2019s (gallery)",
  testimonial: "Aanbeveling (testimonial)",
  faq: "FAQ-vraag",
  about: "Over-de-winkel blok",
  service: "Dienste-highlight",
};

import { inputCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)

export default async function BlokkenAdminPage() {
  await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const blocks = listAllBlocks();
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">Homepage blokken</h1>
      <p className="text-body text-sm mb-6">
        Foto&apos;s, aanbevelingen, veelgestelde vragen, het over-de-winkel blok en Dienste-highlight&apos;s —
        elk blok apart in-/uitzetbaar, sorteerbaar (volgorde = sorteergetal) en uitgelicht merkbaar.
      </p>

      {/* add block */}
      <form action={addBlockAction} className="rounded-xl border border-edge bg-panel p-5 space-y-2 mb-8">
        <div className="font-display font-semibold text-white text-sm">Nieuw blok</div>
        <select name="kind" className={inputCls} defaultValue="testimonial">
          {BLOCK_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <input name="title" placeholder="Titel / vraag / onderschrift *" required minLength={1} maxLength={200} className={inputCls} />
        <textarea name="body" rows={3} placeholder="Tekst (antwoord voor FAQ, verhaal voor testimonial, …)" maxLength={5000} className={inputCls} />
        <div className="grid grid-cols-2 gap-2">
          <input name="author" placeholder="Auteur (anbevelingen, optioneel)" maxLength={200} className={inputCls} />
          <input name="rating" type="number" min={1} max={5} placeholder="Rating 1-5 (testimonial)" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input name="link" placeholder="Link (http(s) of /pad, optioneel)" maxLength={300} className={inputCls} />
          <input name="sort" type="number" placeholder="Volgorde (sorteergetal)" defaultValue={0} className={inputCls} />
        </div>
        <label className="flex items-center gap-2 text-sm text-body">
          <input type="checkbox" name="enabled" defaultChecked /> Ingeschakeld (zichtbaar op de homepage)
        </label>
        <label className="flex items-center gap-2 text-sm text-body">
          <input type="checkbox" name="featured" /> Uitgelicht (aanbevelingsstijl)
        </label>
        <label className="block w-full py-3 text-center rounded-xl border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-sm transition-colors">
          📷 Foto uploaden (gallery/blok, optioneel) — tap om te kiezen
          <input type="file" name="photo" accept="image/*" className="hidden" />
        </label>
        <button type="submit" className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">Plaatsen →</button>
      </form>

      {/* existing blocks */}
      {blocks.length === 0 ? (
        <EmptyState title="Nog geen blokken aangemaakt" hint="Gebruik het formulier hierboven om het eerste homepage-blok aan te maken." />
      ) : (
        <div className="space-y-3">
          {blocks.map((b) => (
            <div key={b.id} className={`rounded-xl border p-4 flex gap-4 items-start ${b.featured ? "border-volt/50 bg-volt/5" : "border-edge bg-panel"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone="info" className="text-[10px] uppercase tracking-wide">{b.kind}</Badge>
                  {b.featured ? <span className="text-[10px] text-volt">★ uitgelicht</span> : null}
                  {!b.enabled ? <span className="text-[10px] text-body/60">verborgen</span> : null}
                  <span className="text-[10px] text-body/60">sort: {b.sort}</span>
                </div>
                <div className="font-semibold text-white mt-1">{b.title || <span className="text-body/50 italic">(geen titel)</span>}</div>
                {b.body && <p className="text-sm text-body mt-1 line-clamp-2">{b.body}</p>}
                {b.author && <div className="text-xs text-body/70 mt-1">— {b.author}{b.rating ? ` (${b.rating}/5)` : ""}</div>}
                {b.image_path && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(b.image_path)!} alt="" className="mt-2 w-24 h-16 object-cover rounded-lg border border-edge" />
                )}
              </div>
              <div className="flex flex-col gap-1.5 shrink-0 items-stretch">
                <form action={toggleBlockAction}>
                  <input type="hidden" name="id" value={b.id} />
                  <input type="hidden" name="current" value={b.enabled ? "1" : ""} />
                  <button type="submit" className="w-full px-3 py-1.5 rounded-lg border border-edge text-body text-xs hover:text-white hover:border-volt/60 transition-colors">
                    {b.enabled ? "Verbergen" : "Zichtbaar maken"}
                  </button>
                </form>
                <details>
                  <summary className="cursor-pointer select-none text-center px-3 py-1.5 rounded-lg border border-volt/30 text-volt text-xs hover:bg-volt/10 transition-colors">Bewerken</summary>
                  <form action={editBlockAction} className="mt-2 space-y-1.5 w-72 max-w-[70vw]">
                    <input type="hidden" name="id" value={b.id} />
                    <input type="hidden" name="existing_image" value={b.image_path ?? ""} />
                    <input name="title" defaultValue={b.title} maxLength={200} placeholder="Titel *" className={inputCls} />
                    <textarea name="body" rows={3} defaultValue={b.body} maxLength={5000} placeholder="Tekst…" className={inputCls} />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input name="author" defaultValue={b.author} maxLength={200} placeholder="Auteur" className={inputCls} />
                      <input name="rating" type="number" min={1} max={5} defaultValue={b.rating ?? ""} placeholder="Rating" className={inputCls} />
                    </div>
                    <input name="link" defaultValue={b.link || undefined} maxLength={300} placeholder="Link (http(s) of /pad)" className={inputCls} />
                    <input name="sort" type="number" defaultValue={b.sort} className={inputCls} />
                    <label className="flex items-center gap-2 text-xs text-body">
                      <input type="checkbox" name="enabled" defaultChecked={!!b.enabled} /> Ingeschakeld
                    </label>
                    <label className="flex items-center gap-2 text-xs text-body">
                      <input type="checkbox" name="featured" defaultChecked={!!b.featured} /> Uitgelicht
                    </label>
                    <label className="block w-full text-center rounded-lg border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-xs py-2 transition-colors">
                      📷 Foto vervangen (optioneel)
                      <input type="file" name="photo" accept="image/*" className="hidden" />
                    </label>
                    <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs hover:bg-volt/25 transition-colors">Opslaan</button>
                  </form>
                </details>
                <form action={removeBlockAction}>
                  <input type="hidden" name="id" value={b.id} />
                  <button type="submit" className="w-full px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Verwijderen</button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}