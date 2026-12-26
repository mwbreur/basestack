import Link from "next/link";
import Image from "next/image";
import type { Presentation } from "@/lib/presentation";
import { t, type PublicLang } from "@/lib/public-i18n";

export function ShowroomHero({ image, present, city, lang, canSell }: {
  image: string; present: Presentation; city: string; lang: PublicLang; canSell: boolean;
}) {
  return (
    <>
      <section className="showroom-hero" data-overlay={present.heroOverlayClass.includes("via-ink/50") ? "subtle" : "strong"} aria-labelledby="showroom-title">
        <Image src={image} alt="" fill sizes="100vw" priority className="showroom-hero-image object-cover" />
        <div className="showroom-hero-scrim" aria-hidden="true" />
        <div className="showroom-hero-content">
          <h1 id="showroom-title">{present.heroTitle || t(lang, "showroom.title")}</h1>
          <p>{present.heroSubtitle || t(lang, "showroom.subtitle")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href={present.cta1.href} className="showroom-button showroom-primary">{present.cta1.label || t(lang, "home.ctaHero")}</Link>
            {canSell && <Link href={present.cta2.href} className="showroom-button showroom-secondary">{present.cta2.label || t(lang, "home.ctaSell")}</Link>}
          </div>
        </div>
      </section>
      <ul className="showroom-trust">
        <li>{t(lang, "showroom.trust.personal")}</li>
        <li>{t(lang, "showroom.trust.price")}</li>
        <li>{t(lang, "showroom.trust.appointment", { city })}</li>
      </ul>
    </>
  );
}

export function ShowroomSellBanner({ lang }: { lang: PublicLang }) {
  return (
    <section className="showroom-sell-banner">
      <h2>{t(lang, "showroom.sellTitle")}</h2>
      <p>{t(lang, "showroom.sellBody")}</p>
      <Link href="/inkoop" className="showroom-button showroom-primary">{t(lang, "home.ctaSell")}</Link>
    </section>
  );
}
