import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getUser, getAdminLang } from "@/lib/db";
import { absPath } from "@/lib/absPath"; // Issue #77: basePath-aware redirect target
import { PasskeyEnroll } from "@/components/PasskeyEnroll";
import { Alert } from "@/components/ui";
import { inputCls, cardBoxCls, labelCls } from "@/lib/ui";
import { changePasswordAction } from "./actions";
import { t } from "@/lib/admin-i18n";

export const metadata: Metadata = { title: "Passkey — admin" };

export default async function PasskeysPage({ searchParams }: { searchParams: Promise<{ error?: string; password?: string }> }) {
  const user = await currentUser();
  // Issue #77: passkey management is strictly own-account — an authenticated, still-existing
  // account only. Deletion already revokes sessions (#90); the existence re-check is
  // defense-in-depth so a stale cookie can never render enrollment for a removed user.
  if (!user || !getUser(user.username)) redirect(absPath("/admin/login"));
  const hasPasskey = !!getUser(user.username)?.passkey_cred;

  const lang = getAdminLang(user.username);
  const { error, password } = await searchParams;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "passkeys.title")}</h1>

      {hasPasskey ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-200">
          {t(lang, "passkeys.registeredNotice")}
        </div>
      ) : (
        <PasskeyEnroll lang={lang} />
      )}

      <p className="text-xs text-body/60">
        {t(lang, "passkeys.explanation")}
      </p>

      {/* Issue #130: in-admin password change (own account, re-authenticated).
          Other sessions are signed out; this device stays signed in. */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold">{t(lang, "password.title")}</h2>
        <p className="text-sm text-body">{t(lang, "password.intro")}</p>
        {error && <Alert tone="error">{error}</Alert>}
        {password === "changed" && <Alert tone="info">{t(lang, "password.changed")}</Alert>}
        <form action={changePasswordAction} className={`${cardBoxCls} grid gap-3 sm:grid-cols-3 sm:items-end`}>
          <label className="block min-w-0">
            <span className={labelCls}>{t(lang, "password.current")}</span>
            <input name="current_password" type="password" required autoComplete="current-password" className={inputCls + " mt-1"} />
          </label>
          <label className="block min-w-0">
            <span className={labelCls}>{t(lang, "password.new")}</span>
            <input name="new_password" type="password" required minLength={10} autoComplete="new-password" className={inputCls + " mt-1"} />
          </label>
          <label className="block min-w-0">
            <span className={labelCls}>{t(lang, "password.confirm")}</span>
            <input name="confirm_password" type="password" required minLength={10} autoComplete="new-password" className={inputCls + " mt-1"} />
          </label>
          <button type="submit" className="rounded-xl bg-volt-action px-4 py-2 text-sm font-semibold text-ink w-full sm:w-auto whitespace-nowrap">
            {t(lang, "password.submit")}
          </button>
        </form>
        <p className="text-xs text-body/60">{t(lang, "password.forgot")}</p>
      </section>
    </div>
  );
}