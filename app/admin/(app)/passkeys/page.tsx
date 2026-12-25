import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getUser, getAdminLang } from "@/lib/db";
import { absPath } from "@/lib/absPath"; // Issue #77: basePath-aware redirect target
import { PasskeyEnroll } from "@/components/PasskeyEnroll";
import { t } from "@/lib/admin-i18n";

export const metadata: Metadata = { title: "Passkey — admin" };

export default async function PasskeysPage() {
  const user = await currentUser();
  // Issue #77: passkey management is strictly own-account — an authenticated, still-existing
  // account only. Deletion already revokes sessions (#90); the existence re-check is
  // defense-in-depth so a stale cookie can never render enrollment for a removed user.
  if (!user || !getUser(user.username)) redirect(absPath("/admin/login"));
  const hasPasskey = !!getUser(user.username)?.passkey_cred;

  const lang = getAdminLang(user.username);

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "passkeys.title")}</h1>

      {hasPasskey ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-200">
          {t(lang, "passkeys.registeredNotice")}
        </div>
      ) : (
        <PasskeyEnroll />
      )}

      <p className="text-xs text-body/60">
        {t(lang, "passkeys.explanation")}
      </p>
    </div>
  );
}