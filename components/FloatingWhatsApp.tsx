import { site } from "@/lib/site";
import { t, type PublicLang } from "@/lib/public-i18n";

/**
 * Lightweight, site-wide WhatsApp action for public pages.
 * Uses the existing Website-instellingen number and intentionally renders
 * nothing until a real international number has been configured.
 */
export function FloatingWhatsApp({ lang }: { lang: PublicLang }) {
  const number = site.whatsapp.replace(/\\D/g, "");
  if (number.length < 8 || number.length > 15) return null;

  const message = t(lang, "whatsapp.message", { site: site.name });
  const href = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t(lang, "whatsapp.label", { site: site.name })}
      title={t(lang, "whatsapp.title")}
      className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)] md:bottom-6 z-40 inline-flex min-h-14 items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-semibold text-[#073B1D] shadow-lg shadow-black/30 transition-transform hover:scale-105 hover:bg-[#20c45e] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#25D366]"
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-6 w-6 fill-current">
        <path d="M16.04 3C8.9 3 3.1 8.78 3.1 15.9c0 2.27.6 4.49 1.75 6.44L3 29l6.83-1.79a12.95 12.95 0 0 0 6.2 1.57h.01c7.13 0 12.94-5.78 12.94-12.9 0-3.45-1.35-6.7-3.8-9.14A12.86 12.86 0 0 0 16.04 3Zm0 23.6h-.01c-1.9 0-3.77-.51-5.4-1.48l-.39-.23-4.05 1.06 1.08-3.94-.25-.4a10.7 10.7 0 0 1-1.65-5.71c0-5.91 4.82-10.72 10.74-10.72 2.87 0 5.57 1.12 7.6 3.15a10.66 10.66 0 0 1 3.14 7.6c0 5.91-4.82 10.72-10.73 10.72Zm5.89-8.03c-.32-.16-1.9-.94-2.2-1.05-.3-.1-.51-.16-.73.16-.21.32-.84 1.05-1.03 1.26-.19.22-.38.24-.7.08-.32-.16-1.36-.5-2.59-1.6-.96-.85-1.61-1.9-1.8-2.22-.19-.32-.02-.49.14-.65.15-.14.32-.38.48-.57.16-.19.21-.32.32-.54.1-.21.05-.4-.03-.56-.08-.16-.73-1.74-1-2.38-.26-.62-.53-.54-.73-.55h-.62c-.21 0-.56.08-.86.4-.3.32-1.13 1.1-1.13 2.68s1.16 3.1 1.32 3.31c.16.21 2.28 3.48 5.52 4.88.77.33 1.37.53 1.84.68.77.24 1.47.21 2.02.13.62-.09 1.9-.78 2.17-1.53.27-.75.27-1.4.19-1.53-.08-.13-.29-.21-.61-.37Z" />
      </svg>
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  );
}
