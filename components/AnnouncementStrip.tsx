import Link from "next/link";
import { announcementState } from "@/lib/announcement";
import { t, type PublicLang } from "@/lib/public-i18n";

/**
 * Issue #38B: owner-managed announcement strip, rendered ABOVE <TopNav> in
 * app/(public)/layout.tsx so it pushes content down instead of overlaying the
 * sticky header / fixed mobile tab bar. Server component — reads live settings
 * per request (the public layout is force-dynamic) and renders nothing when the
 * strip is disabled or the text is empty. The destination is re-validated here,
 * so a bad DB row can never produce a javascript:/data: href.
 */
export function AnnouncementStrip({ lang }: { lang: PublicLang }) {
  const { enabled, text, href } = announcementState();
  if (!enabled || !text) return null;

  const message = href ? (
    <Link href={href} className="font-semibold text-white underline decoration-white/50 underline-offset-2 transition-colors hover:decoration-white">
      {text}
    </Link>
  ) : (
    <span className="font-medium text-white">{text}</span>
  );

  return (
    <section role="region" aria-label={t(lang, "announcement.label")} className="border-b border-volt/40 bg-volt/15 px-4 py-2.5 text-center">
      <p className="mx-auto max-w-6xl text-sm leading-snug">{message}</p>
    </section>
  );
}
