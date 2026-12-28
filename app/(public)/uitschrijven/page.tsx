import type { Metadata } from "next";
import { getPublicLang, t } from "@/lib/public-i18n";
import { pageSeo } from "@/lib/seo";
import { verifyUnsubscribeToken, normalizeNewsletterEmail } from "@/lib/unsubscribe";
import { unsubscribeConfirmAction } from "./actions";

export async function generateMetadata() {
  const lang = await getPublicLang();
  return pageSeo({ title: t(lang, "unsub.title"), path: "/uitschrijven" });
}

/**
 * Public newsletter unsubscribe (owner request 2026-12-26). The link in every sent
 * newsletter is /uitschrijven?e=<email>&t=<signed token>. Token verifies against the
 * server secret; nothing is deleted until the visitor presses the confirm button.
 */
export default async function UitschrijvenPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getPublicLang();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const email = normalizeNewsletterEmail(typeof sp.e === "string" ? sp.e : "");
  const token = typeof sp.t === "string" ? sp.t : "";

  if (status === "done") {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 space-y-3 text-center">
        <h1 className="font-display text-3xl font-bold text-on-ink">{t(lang, "unsub.title")}</h1>
        <p className="text-body/80">{t(lang, "unsub.done")}</p>
      </section>
    );
  }

  const valid = email.length > 0 && verifyUnsubscribeToken(email, token);
  if (!valid) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 space-y-3 text-center">
        <h1 className="font-display text-3xl font-bold text-on-ink">{t(lang, "unsub.title")}</h1>
        <p className="text-body/80">{t(lang, "unsub.invalid")}</p>
        <p className="text-sm text-body/60">{t(lang, "unsub.invalidNote")}</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-16 space-y-4 text-center">
      <h1 className="font-display text-3xl font-bold text-on-ink">{t(lang, "unsub.title")}</h1>
      <p className="text-body/80">{t(lang, "unsub.intro")}</p>
      <p className="text-sm text-body/60 break-all">{t(lang, "unsub.emailLine").replace("{email}", email)}</p>
      <form action={unsubscribeConfirmAction} className="flex items-center justify-center gap-3 pt-2">
        <input type="hidden" name="e" value={email} />
        <input type="hidden" name="t" value={token} />
        <button type="submit" className="rounded-xl bg-volt-action hover:bg-volt-dim px-6 py-3 text-white font-semibold transition-colors">
          {t(lang, "unsub.confirm")}
        </button>
      </form>
    </section>
  );
}