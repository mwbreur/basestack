import { listNieuws, getTranslation, hasTranslation, getAdminLang } from "@/lib/db";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { mediaUrl } from "@/lib/urls";
import { addNieuwsPost, editNieuwsPost, removeNieuwsPost } from "./actions";
import { EmptyState } from "@/components/ui";
import { t } from "@/lib/admin-i18n";

export const dynamic = "force-dynamic"; // posts must appear immediately after admin edits

const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });

export default async function NieuwsAdminPage() {
  const { username } = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #41: per-admin UI language
  const posts = listNieuws();
  return (
    <div>
      <h1 className="font-display text-2xl md:text-3xl font-bold mb-1">{t(lang, "nieuws.title")}</h1>
      <p className="text-body text-sm mb-6">{t(lang, "nieuws.intro")}</p>

      {/* add post */}
      <form action={addNieuwsPost} className="rounded-xl border border-edge bg-panel p-5 space-y-3 mb-8">
        <div className="font-display font-semibold text-white text-sm">{t(lang, "nieuws.newPost")}</div>
        <input name="title" placeholder={t(lang, "nieuws.titlePlaceholder")} required minLength={2} maxLength={200}
          className="w-full rounded-xl bg-ink border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        <textarea name="body" rows={3} placeholder={t(lang, "nieuws.bodyPlaceholder")} maxLength={5000}
          className="w-full rounded-xl bg-ink border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        <input name="title_en" placeholder={t(lang, "nieuws.titleEnPlaceholder")} maxLength={200}
          className="w-full rounded-xl bg-ink border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        <textarea name="body_en" rows={3} placeholder={t(lang, "nieuws.bodyEnPlaceholder")} maxLength={5000}
          className="w-full rounded-xl bg-ink border border-edge px-4 py-2.5 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        <label className="block w-full py-3 text-center rounded-xl border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-sm transition-colors">
          {t(lang, "nieuws.addPhoto")}
          <input type="file" name="photo" accept="image/*" className="hidden" />
        </label>
        <button type="submit" className="px-6 py-3 rounded-xl bg-volt-action hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">{t(lang, "nieuws.publish")}</button>
      </form>

      {/* existing posts */}
      {posts.length === 0 ? (
        <EmptyState title={t(lang, "nieuws.emptyTitle")} hint={t(lang, "nieuws.emptyHint")} />
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <div key={p.id} className="rounded-xl border border-edge bg-panel p-4 flex gap-4 items-start">
              {p.image_path && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(p.image_path)!} alt="" className="w-24 h-16 object-cover rounded-lg border border-edge shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white">{p.title}</div>
                <div className="text-xs text-body mt-0.5">{fmtDate(p.created_at)}</div>
                {p.body && <p className="text-sm text-body mt-1 line-clamp-2">{p.body}</p>}
              </div>
              <div className="flex flex-col gap-1.5 shrink-0 items-stretch">
                {/* Issue #42: translation status — EN ✓ when an English title or body override exists */}
                {(() => { const en = hasTranslation("nieuws", p.id, "title", "en") || hasTranslation("nieuws", p.id, "body", "en"); return <div className={`text-center text-[10px] font-semibold tracking-wide ${en ? "text-emerald-300" : "text-body/40"}`}>EN {en ? "✓" : "—"}</div>; })()}
                <details>
                  <summary className="cursor-pointer select-none text-center px-3 py-1.5 rounded-lg border border-volt/30 text-volt text-xs hover:bg-volt/10 transition-colors">{t(lang, "nieuws.edit")}</summary>
                  <form action={editNieuwsPost} className="mt-2 space-y-1.5 w-72 max-w-[70vw]">
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="existing_image" value={p.image_path ?? ""} />
                    <input name="title" defaultValue={p.title} required minLength={2} maxLength={200} placeholder={t(lang, "nieuws.titlePlaceholder")}
                      className="w-full rounded-lg bg-ink border border-edge px-3 py-1.5 text-white text-sm focus:border-volt outline-none" />
                    <textarea name="body" rows={3} defaultValue={p.body} maxLength={5000} placeholder={t(lang, "nieuws.textPlaceholder")}
                      className="w-full rounded-lg bg-ink border border-edge px-3 py-1.5 text-white text-sm focus:border-volt outline-none" />
                    <input name="title_en" defaultValue={getTranslation("nieuws", p.id, "title", "en") ?? ""} maxLength={200} placeholder={t(lang, "nieuws.titleEnPlaceholder")}
                      className="w-full rounded-lg bg-ink border border-edge px-3 py-1.5 text-white text-sm focus:border-volt outline-none" />
                    <textarea name="body_en" defaultValue={getTranslation("nieuws", p.id, "body", "en") ?? ""} maxLength={5000} placeholder={t(lang, "nieuws.bodyEnPlaceholder")}
                      className="w-full rounded-lg bg-ink border border-edge px-3 py-1.5 text-white text-sm focus:border-volt outline-none" />
                    <label className="block w-full text-center rounded-lg border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-xs py-2 transition-colors">
                      {t(lang, "nieuws.replacePhoto")}
                      <input type="file" name="photo" accept="image/*" className="hidden" />
                    </label>
                    <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs hover:bg-volt/25 transition-colors">{t(lang, "nieuws.save")}</button>
                  </form>
                </details>
                <form action={removeNieuwsPost}>
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">{t(lang, "nieuws.delete")}</button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}