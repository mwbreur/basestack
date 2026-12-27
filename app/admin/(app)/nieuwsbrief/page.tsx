import Link from "next/link";
import { requireAreaPage } from "@/lib/auth"; // Issue #108: page-level area guard
import { getAdminLang, countNewsletterSubscribers, listNewsletterSubscribers } from "@/lib/db";
import { t } from "@/lib/admin-i18n";
import { absPath } from "@/lib/absPath";
import { cardCls, inputCls, btnCls } from "@/lib/ui";
import { HelpHint } from "@/components/HelpHint";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";

const ghostBtn = "rounded-xl border border-edge px-4 py-2 text-sm text-body hover:border-volt/60 transition-colors";
import { saveSmtpAction, sendTestMailAction, sendBroadcastAction, deleteSubscriberAction } from "./actions";
import { readSmtpConfig } from "@/lib/smtp-config";

export const dynamic = "force-dynamic";

/** Banner text for ?err= values: i18n keys render translated, raw strings (SMTP errors) pass through. */
function errText(lang: "nl" | "en", err: string): string {
  if (["smtp.incomplete", "smtp.invalidHost", "smtp.badPort", "smtp.badTestAddress",
       "nb.mailNotConfigured", "nb.noSubscribers", "nb.incompleteMessage", "nb.bodyTooLong"].includes(err)) {
    return t(lang, err);
  }
  return err;
}

export default async function NieuwsbriefPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Issue #108: the subscriber list (e-mail addresses) and SMTP config are settings data —
  // hiding the nav item is not authorization, so enforce the area on the route itself.
  const { username } = await requireAreaPage("settings");
  const lang = getAdminLang(username);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const rows = listNewsletterSubscribers(q);
  const total = countNewsletterSubscribers();
  const smtp = readSmtpConfig();

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="font-display text-xl font-bold">{t(lang, "nb.title")}</h1>
        <span className="text-xs text-muted border border-edge rounded-full px-2 py-0.5">
          {t(lang, "nb.countLabel")}: <b className="text-white">{total}</b>
        </span>
      </header>
      <p className="text-sm text-muted">{t(lang, "nb.intro")}</p>

      {/* result banners — every message goes through t(lang); SMTP errors stay technical */}
      {sp.smtp && <div className="rounded-lg border border-volt/40 bg-volt/10 px-3 py-2 text-sm">{t(lang, "shell.saved")}</div>}
      {sp.test && <div className="rounded-lg border border-volt/40 bg-volt/10 px-3 py-2 text-sm">{t(lang, "nb.testSentOk")}</div>}
      {sp.deleted && <div className="rounded-lg border border-edge bg-panel px-3 py-2 text-sm">{t(lang, "shell.saved")}</div>}
      {typeof sp.sent === "string" && (
        <div className="rounded-lg border border-volt/40 bg-volt/10 px-3 py-2 text-sm">
          {t(lang, "nb.sentOk").replace("{n}", sp.sent)}
          {sp.failed && sp.failed !== "0" ? ` · ${sp.failed} ✗` : ""}
        </div>
      )}
      {typeof sp.err === "string" && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm">{errText(lang, sp.err)}</div>
      )}

      {/* subscribers */}
      <section className={cardCls}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <h2 className="font-display font-bold">{t(lang, "nb.countLabel")}</h2>
          <div className="flex items-center gap-2">
            <form method="get" className="flex items-center gap-2">
              <input name="q" defaultValue={q} placeholder={t(lang, "nb.searchPlaceholder")} className={inputCls} />
              <button type="submit" className={ghostBtn}>{t(lang, "nb.search")}</button>
            </form>
            <Link href={absPath(`/admin/nieuwsbrief/export${q ? `?q=${encodeURIComponent(q)}` : ""}`)} className={ghostBtn}>
              {t(lang, "nb.exportCsv")}
            </Link>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">{t(lang, "nb.empty")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted border-b border-edge">
                <th className="py-2">{t(lang, "nb.colEmail")}</th>
                <th className="py-2">{t(lang, "nb.colSince")}</th>
                <th className="py-2 w-8"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-edge/50 last:border-0">
                  <td className="py-2 break-all">{r.email}</td>
                  <td className="py-2 text-muted whitespace-nowrap">{new Date(r.created_at * 1000).toLocaleDateString(lang === "nl" ? "nl-NL" : "en-GB")}</td>
                  <td className="py-2 text-right">
                    <form action={deleteSubscriberAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmSubmit message={t(lang, "nb.deleteConfirm")} className="text-xs text-red-400 hover:text-red-300">{t(lang, "nb.delete")}</ConfirmSubmit>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* send — details[data-persist] keeps the panel open across saves (admin layout mounts PersistDisclosure) */}
      <details data-persist className={cardCls}>
        <summary className="font-display font-bold cursor-pointer select-none">{t(lang, "nb.sendTitle")}</summary>
        <p className="text-sm text-muted mb-3 mt-2">{t(lang, "nb.sendIntro")}</p>
        <form action={sendBroadcastAction} className="space-y-3">
          <div>
            <label className="block text-xs text-muted mb-1">
              {t(lang, "nb.subjectLabel")}
              <HelpHint text={t(lang, "help.nbBroadcast")} />
            </label>
            <input name="subject" maxLength={200} required className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">{t(lang, "nb.bodyLabel")}</label>
            <textarea name="body" rows={8} required maxLength={20000} className={`${inputCls} font-mono text-xs`} />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button type="submit" className={btnCls}>{t(lang, "nb.send")}</button>
            <span className="text-xs text-muted">{t(lang, "help.nbBroadcast")}</span>
          </div>
        </form>
      </details>

      {/* SMTP / Gmail */}
      <details data-persist className={cardCls} open>
        <summary className="font-display font-bold cursor-pointer select-none">{t(lang, "smtp.title")}</summary>
        <p className="text-sm text-muted mb-1 mt-2">{t(lang, "smtp.intro")}</p>
        <p className="text-xs text-muted mb-3">
          <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-volt hover:underline">
            {t(lang, "smtp.guideLink")} ↗
          </a>
          {" · "}docs/GMAIL_NIEUWSBRIEF.md
        </p>
        <form action={saveSmtpAction} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-muted mb-1">
              {t(lang, "smtp.hostLabel")} <HelpHint text={t(lang, "help.smtpHost")} />
            </label>
            <input name="host" defaultValue={smtp.host ?? ""} placeholder="smtp.gmail.com" className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">
              {t(lang, "smtp.portLabel")} <HelpHint text={t(lang, "help.smtpPort")} />
            </label>
            <input name="port" type="number" min={1} max={65535} defaultValue={smtp.port ?? 465} className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">
              {t(lang, "smtp.userLabel")} <HelpHint text={t(lang, "help.smtpUser")} />
            </label>
            <input name="user" type="email" defaultValue={smtp.user ?? ""} placeholder="you@gmail.com" className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">
              {t(lang, "smtp.passLabel")} <HelpHint text={t(lang, "help.smtpPass")} />
            </label>
            <input name="pass" defaultValue={smtp.pass ?? ""} placeholder="xxxx xxxx xxxx xxxx" className={inputCls} required autoComplete="off" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-muted mb-1">
              {t(lang, "smtp.fromLabel")} <HelpHint text={t(lang, "help.smtpFrom")} />
            </label>
            <input name="from" defaultValue={smtp.from ?? ""} placeholder="MotoSchurink" className={inputCls} />
          </div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <button type="submit" className={btnCls}>{t(lang, "smtp.save")}</button>
          </div>
        </form>

        {/* test mail to yourself */}
        <form action={sendTestMailAction} className="mt-4 flex items-center gap-2 flex-wrap border-t border-edge pt-3">
          <input name="testTo" type="email" required defaultValue={username ?? ""} placeholder="jij@zelf.nl" className={`${inputCls} max-w-xs`} />
          <button type="submit" className={ghostBtn}>{t(lang, "nb.testMail")}</button>
        </form>
      </details>
    </div>
  );
}