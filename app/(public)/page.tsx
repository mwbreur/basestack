import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { getSetting, marqueeBikes, publicPhotos, listNieuws, listPublicBlocks, resolveLocalized } from "@/lib/db";
import { safeAnnouncementHref } from "@/lib/announcement";
import { BlockGallery } from "@/components/BlockGallery";
import { getPublicLang, t } from "@/lib/public-i18n";
import { mediaUrl, thumbUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { SaleMarquee } from "@/components/SaleMarquee";
import { resolveBrandingNow } from "@/lib/preview-branding";
import { NewsCard } from "@/components/NewsCard";
import { BikeCard } from "@/components/BikeParts";
import { ShowroomHero, ShowroomSellBanner } from "@/components/ShowroomHero";
import { resolveStorefrontTheme, STOREFRONT_THEME_KEY } from "@/lib/storefront-theme";
import { site } from "@/lib/site";
import { isModuleDisabled } from "@/lib/modules";
import { presentation } from "@/lib/presentation";
import { sanitizeItemDisplay } from "@/lib/storefront-wizard";

export const dynamic = "force-dynamic"; // featured inventory must reflect admin edits immediately

const heroUpload = path.join(process.cwd(), "uploads", "hero.webp");
const brandBanner = path.join(process.cwd(), "public", "banner.jpg");

/* Small inline SVG icons — no icon dependency needed. */
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 text-volt" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

export default async function Home() {
  const lang = await getPublicLang();
  const bikes = marqueeBikes().map((b) => ({
    ...b,
    thumb: publicPhotos(b.id)[0]?.path ?? null,
  }));
  const nieuws = listNieuws(6);
  // Issue #37: owner-managed homepage blocks (gallery/testimonials/FAQ/about/services).
  // Empty or fully-disabled kinds render nothing — no awkward gaps.
  const blocks = listPublicBlocks();
  // Issue #36: owner-curated hero presentation; every field falls back to the pre-#36 default.
  const present = presentation();
  const showroom = resolveStorefrontTheme(getSetting(STOREFRONT_THEME_KEY)) === "showroom";
  // Banner priority: the picked banner (brand_hero, any category dir) wins, then legacy root
  // hero.webp, then the shipped public/banner.jpg. Before this the picker wrote brand_hero but
  // NOTHING read it publicly — a picked banner was a dead photo.
  // Banner priority: wizard-preview pick (wizpreview cookie, disk-validated) first, then the picked
  // banner (brand_hero, any category dir), then legacy root hero.webp, then the shipped public/banner.jpg.
  const branding = await resolveBrandingNow();
  const heroPick = branding.hero;
  const pickedHero = heroPick && /^[\w-]+\/(?:[\w.-]+\/)?[\w.-]+\.(webp|png|jpe?g)$/i.test(heroPick) && fs.existsSync(path.join(process.cwd(), "uploads", heroPick)) ? mediaUrl(heroPick) : null;
  const customHero = pickedHero || (fs.existsSync(heroUpload) ? mediaUrl("hero.webp") : null);
  const heroUrl = customHero || (fs.existsSync(brandBanner) ? absPath("/banner.jpg") : null);
  const canSell = !isModuleDisabled("inkoop");
  // Module toggles (settings → Overig → Modules): checked = hidden. Gate the homepage
  // news feed and the owner-managed content blocks on them so those toggles are real.
  const showNews = !isModuleDisabled("nieuws");
  const showBlocks = !isModuleDisabled("blocks");
  // Showroom trust bar: owner-editable (trust_enabled/trust_1..3); empty fields keep the i18n
  // defaults, and {city} in any custom text resolves to the configured city.
  const trustEnabled = String(getSetting("trust_enabled") ?? "on").trim() !== "off";
  const fillTrust = (stored: unknown, fallback: string) =>
    (String(stored ?? "").trim() || fallback).replaceAll("{city}", site.city);
  const trustItems = [
    fillTrust(getSetting("trust_1"), t(lang, "showroom.trust.personal")),
    fillTrust(getSetting("trust_2"), t(lang, "showroom.trust.price")),
    fillTrust(getSetting("trust_3"), t(lang, "showroom.trust.appointment", { city: site.city })),
  ];
  const featured = bikes.filter((bike) => bike.status !== "sold").slice(0, 3);
  const displayBikes = showroom ? featured : bikes;
  // Wizard step 4 (fx_display): classic home ships the scrolling band; standard/customFx render a product grid.
  const itemDisplay = sanitizeItemDisplay(getSetting("fx_display"));

  return (
    <>
      {/* Hero - full-bleed banner scales proportionally with the viewport; CTAs scale with it */}
      {/* "sf-hero"/"sf-hero-media" are the storefront-fx hooks (parallax + showcase hero); showroom swaps in ShowroomHero. */}
      {showroom ? <ShowroomHero image={customHero || absPath("/themes/showroom/hero.webp")} present={present} city={site.city} lang={lang} canSell={canSell} trust={{ enabled: trustEnabled, items: trustItems }} /> : <section className="sf-hero relative w-full overflow-hidden bg-ink">
        {heroUrl ? (
          /* Issue #24 §5: full-bleed hero — 100vw by definition; priority keeps the pre-conversion
             eager load (LCP image) while next/image owns the loading/decoding attributes. */
          <Image src={heroUrl} alt={t(lang, "home.heroAlt", { site: site.name })} sizes="100vw" priority className="sf-hero-media block w-full h-auto" />
        ) : (
          <div className="w-full aspect-[1707/282] bg-[radial-gradient(120%_120%_at_80%_10%,#3b2a63_0%,#16161a_45%,#0b0b0d_100%)]" />
        )}
        {/* Issue #36 fix: the scrim must paint OVER the photo, not under it. Previously the gradient
            div sat in normal flow below the <Image>, so on the classic theme none/subtle/strong all
            rendered identically (a transparent→ink gradient over the section's own bg-ink is invisible).
            Now it is an absolute overlay across the whole hero; pointer-events-none keeps CTAs clickable
            and `relative` on the content wrapper lifts text/buttons above the scrim (positioned siblings
            otherwise paint above non-positioned ones). */}
        {present.heroOverlayClass ? (
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${present.heroOverlayClass}`} />
        ) : null}
        {/* Padding stays on the wrapper in every preset so swapping overlays never shifts the layout. */}
        <div className="relative pt-[clamp(0.5rem,1.5vw,1.5rem)] pb-[clamp(0.75rem,2vw,1.5rem)]">
          <div className="mx-auto max-w-6xl px-[clamp(0.75rem,3vw,2rem)]">
            {/* Optional owner-written headline — renders only when set; empty = pre-#36 hero */}
            {present.heroTitle ? (
              <div className="mb-[clamp(0.5rem,1.4vw,1rem)] text-center">
                <h2 className="font-display font-bold text-on-ink [text-wrap:balance] text-[clamp(1.4rem,3.2vw,2.6rem)] drop-shadow-[0_2px_10px_rgba(11,11,13,0.7)]">{present.heroTitle}</h2>
                {present.heroSubtitle ? (
                  <p className="mt-1 text-frost/90 text-[clamp(0.85rem,1.6vw,1.1rem)] [text-wrap:pretty] drop-shadow-[0_1px_6px_rgba(11,11,13,0.8)]">{present.heroSubtitle}</p>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-[clamp(0.5rem,1.4vw,0.875rem)] justify-center md:justify-end animate-rise">
              {/* Issue #36: CTA labels/destinations overridable; hrefs validated in lib/presentation */}
              <Link href={present.cta1.href} className="whitespace-nowrap rounded-[clamp(0.5rem,0.8vw,0.75rem)] px-[clamp(0.85rem,2vw,1.5rem)] py-[clamp(0.5rem,1.1vw,0.8125rem)] text-[clamp(0.75rem,1.6vw,1.0625rem)] leading-tight font-semibold bg-volt-action hover:bg-volt-dim text-white glow-volt transition-colors">
                {present.cta1.label || t(lang, "home.ctaHero")}
              </Link>
              <Link href={present.cta2.href} className="whitespace-nowrap rounded-[clamp(0.5rem,0.8vw,0.75rem)] px-[clamp(0.85rem,2vw,1.5rem)] py-[clamp(0.5rem,1.1vw,0.8125rem)] text-[clamp(0.75rem,1.6vw,1.0625rem)] leading-tight font-semibold border border-edge bg-panel/60 backdrop-blur hover:border-volt/60 text-on-ink transition-colors">
                {present.cta2.label || t(lang, "home.ctaSell")} →
              </Link>
            </div>
          </div>
        </div>
      </section>}

      {/* "shell" is the wizard's container-width hook (layout_container → --site-container); showroom goes wide. */}
      <div className={showroom ? "showroom-home mx-auto max-w-[90rem] px-4 md:px-8 pb-16" : "shell mx-auto max-w-6xl px-4 pb-16"}>
      {/* Featured inventory */}
      <section className={showroom ? "mt-7" : "mt-8 md:mt-14"}>
        <div className={showroom ? "flex flex-wrap items-end justify-between gap-2 mb-4" : "flex items-end justify-between mb-4"}>
          <h2 className={showroom ? "showroom-section-title" : "font-display text-2xl font-bold"}>{showroom ? t(lang, "showroom.inventory") : <>{t(lang, "home.recentTitle")} <span className="text-volt">{t(lang, "home.recentAccent")}</span> {t(lang, "home.recentSub")}</>}</h2>
          <Link href="/motoren" className="text-sm text-volt hover:underline whitespace-nowrap">{showroom ? t(lang, "showroom.viewAll") : t(lang, "home.viewAll")} →</Link>
        </div>
        {displayBikes.length === 0 ? (
          <p className="text-body border border-edge rounded-xl p-8 text-center">{showroom ? t(lang, "showroom.empty") : t(lang, "home.noBikes")}{" "}
          {(!showroom || canSell) && <Link href="/inkoop" className="text-volt hover:underline">{t(lang, "home.sellIn")}</Link>}{(!showroom || canSell) && "."}</p>
        ) : showroom ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((bike) => <BikeCard key={bike.id} bike={bike} thumb={bike.thumb ? mediaUrl(thumbUrl(bike.thumb)) : null} lang={lang} showroom />)}
          </div>
        ) : itemDisplay === "marquee" ? (
          <SaleMarquee lang={lang} bikes={bikes.map((b) => ({ ...b, thumb: b.thumb ? mediaUrl(thumbUrl(b.thumb)) : null }))} />
        ) : (
          /* standard/customFx — wizard-controlled product grid; customFx adds the volt-glow hover via globals.css */
          <div className="product-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {bikes.map((bike) => <BikeCard key={bike.id} bike={bike} thumb={bike.thumb ? mediaUrl(thumbUrl(bike.thumb)) : null} lang={lang} />)}
          </div>
        )}
      </section>

      {showroom && canSell && <ShowroomSellBanner lang={lang} />}

      {/* News — managed at /admin/nieuws */}
      {showNews && nieuws.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">{t(lang, "home.newsTitle")}</h2>
          {/* "news-grid" is the wizard's column-count hook (layout_grid / layout_mobile_cols). */}
          <div className="news-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {nieuws.map((p) => (
              <NewsCard key={p.id} lang={lang}
                imageSrc={p.image_path ? mediaUrl(p.image_path) : null}
                title={resolveLocalized(p.title, "nieuws", p.id, "title", lang)}
                dateLabel={new Date(p.created_at * 1000).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric" })}
                body={p.body ? resolveLocalized(p.body, "nieuws", p.id, "body", lang) : null} />
            ))}
          </div>
        </section>
      )}

      {/* Issue #37: owner-managed content blocks — each section renders only when it has enabled items */}
      {showBlocks && blocks.gallery.some((b) => b.image_path) && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">{t(lang, "home.blocksGallery")}</h2>
          <BlockGallery lang={lang} items={blocks.gallery.filter((b) => b.image_path).map((b) => ({ src: mediaUrl(b.image_path!)!, alt: b.title?.trim() || t(lang, "home.blocksImageAlt") }))} />
        </section>
      )}

      {showBlocks && blocks.testimonial.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">{t(lang, "home.blocksTestimonials")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {blocks.testimonial.map((tb) => (
              <figure key={tb.id} className={`rounded-xl border p-5 ${tb.featured ? "border-volt/60 bg-volt/5" : "border-edge bg-panel"}`}>
                {typeof tb.rating === "number" && tb.rating >= 1 && (
                  <div className="text-volt text-sm mb-2" aria-label={`${tb.rating}/5`}>{"★".repeat(Math.min(5, Math.max(1, tb.rating)))}</div>
                )}
                <blockquote className="text-sm text-body whitespace-pre-line">{tb.body}</blockquote>
                {tb.author && <figcaption className="mt-3 text-xs uppercase tracking-wide text-body/70">— {tb.author}{new Date(tb.created_at * 1000).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "short", year: "numeric" })}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}

      {showBlocks && blocks.faq.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">{t(lang, "home.blocksFaq")}</h2>
          <div className="rounded-xl border border-edge bg-panel px-6">
            {blocks.faq.map((q) => (
              <details key={q.id} className="group border-b border-edge/60 py-4 transition-colors open:border-b-0">
                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none marker:hidden [&::-webkit-details-marker]:hidden">
                  <span className="font-display font-semibold text-base text-on-ink">{q.title}</span>
                  <span className="text-volt shrink-0 text-sm transition-transform group-open:rotate-90" aria-hidden="true">▸</span>
                </summary>
                {q.body && <p className="pt-2 pb-1 text-sm text-body whitespace-pre-line">{q.body}</p>}
              </details>
            ))}
          </div>
        </section>
      )}

      {showBlocks && blocks.about[0]?.body && (
        <section className="mt-14 grid gap-6 md:grid-cols-[1fr_1.25fr] items-start">
          <h2 className="font-display text-2xl font-bold md:sticky md:top-20">{t(lang, "home.blocksAbout")}</h2>
          <div className="text-sm text-body leading-relaxed whitespace-pre-line">{blocks.about[0]?.body}</div>
        </section>
      )}

      {showBlocks && blocks.service.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">{t(lang, "home.blocksServices")}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {blocks.service.map((s) => {
              const href = safeAnnouncementHref(s.link); // re-validate on render — never trust stored data
              const inner = (
                <>
                  <h3 className="font-display font-semibold text-lg">{s.title}</h3>
                  {s.body && <p className="mt-1 text-sm text-body">{s.body}</p>}
                </>
              );
              return href ? (
                <Link key={s.id} href={href} className="group rounded-xl border border-edge bg-panel p-6 hover:border-volt/50 transition-colors">{inner}</Link>
              ) : (
                <div key={s.id} className="rounded-xl border border-edge bg-panel p-6">{inner}</div>
              );
            })}
          </div>
        </section>
      )}

      {/* Services strip */}
      <section className="mt-14 grid gap-4 md:grid-cols-3">
        {[
          { href: "/motoren", title: t(lang, "home.services.sale.title"), d: t(lang, "home.services.sale.body") },
          { href: "/inkoop", title: t(lang, "home.services.buy.title"), d: t(lang, "home.services.buy.body") },
          { href: "/onderhoud", title: t(lang, "home.services.service.title"), d: t(lang, "home.services.service.body") },
        ].map((s) => (
          <Link key={s.href} href={s.href} className="group rounded-xl border border-edge bg-panel p-6 hover:border-volt/50 transition-colors">
            <div className="w-10 h-10 rounded-lg bg-volt/15 border border-volt/30 flex items-center justify-center mb-4 text-volt font-display font-bold">→</div>
            <h3 className="font-display font-semibold text-lg">{s.title}</h3>
            <p className="mt-1 text-sm text-body">{s.d}</p>
          </Link>
        ))}
      </section>
      </div>
    </>
  );
}
/* Issue #38A: per-route SEO metadata (canonical + OG/Twitter) via lib/seo. */
import { pageSeo } from "@/lib/seo";
export async function generateMetadata() {
  const { site } = await import("@/lib/site");
  return pageSeo({ title: `${site.name} — ${site.tagline}`, path: "/" });
}
import Image from "next/image";
