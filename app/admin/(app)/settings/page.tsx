import fs from "node:fs";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import path from "node:path";
import Link from "next/link";
import { site } from "@/lib/site";
import { currencyCode } from "@/lib/format";
import { getSetting, getAdminLang } from "@/lib/db";
import { t } from "@/lib/admin-i18n";
import { HelpHint } from "@/components/HelpHint";
import { presentationFlags } from "@/lib/presentation";
import { mediaUrl } from "@/lib/urls";
import { BRAND_DIRS, isBrandMediaRel, listBrandMedia } from "@/lib/uploads";
import { isModuleDisabled } from "@/lib/modules";
import {
  saveAnnouncementAction,
  saveBrandingAction,
  applyQuickThemeAction,
  saveColorsAction,
  saveContactAction,
  saveSocialsAction,
  resetBannerAction,
  uploadBannerAction,
  uploadFaviconAction,
  uploadFooterAction,
  uploadLogoAction,
  pickBrandMediaAction,
  deleteBrandMediaAction,
  savePresentationAction,
  reopenWizardAction,
  saveCurrencyAction,
  saveBusinessDefaultsAction,
  saveModulesAction,
  saveStorefrontWizardAction,
  resetStorefrontWizardAction,
  uploadWizardAssetAction,
} from "./actions";
import { StorefrontWizard } from "@/components/StorefrontWizard";
import { BASE_PATH } from "@/lib/absPath";
import { STOREFRONT_THEME_KEY, resolveStorefrontTheme } from "@/lib/storefront-theme";
import { STOREFRONT_THEMES as THEME_IDENTITIES } from "@/lib/storefront-themes";
import { resolveStorefrontFx } from "@/lib/storefront-playground";
import { WIZARD_CONFIG_KEY, sanitizeItemDisplay, sanitizeWizardConfig, wizardDefaults } from "@/lib/storefront-wizard";

export const dynamic = "force-dynamic"; // always read live settings, never a build-time snapshot

import { inputCls as input, labelCls as label, btnCls, fileBtnCls, cardCls } from "@/lib/ui"; // issue #69: cardCls now canonical too
import { Button } from "@/components/ui";
import { BrandAutoUpload, BrandDeleteButton } from "@/components/BrandMediaControls";
import { ThemePresets } from "@/components/ThemePresets";
import { SettingsSearch } from "@/components/SettingsSearch";
import { SettingsFoldControls } from "@/components/SettingsFoldControls";

// Owner decision 2026-12-26: EVERY settings section is foldable — the Issue #24 §4 split
// (required sections always open, optional ones collapsible) made the page inconsistent.
// data-persist: PersistDisclosure remembers open/closed across saves/reloads.
// data-settings-card: the search field filters and auto-opens matching panels.
// id: anchor target — e.g. the wizard's "uploads beheren" button scrolls to #branding-section.
function Card({ title, hint, children, id }: { title: string; hint?: string; children: React.ReactNode; id?: string }) {
  return (
    <details data-persist data-settings-card id={id} className={`${cardCls}${id ? " scroll-mt-24" : ""}`}>
      <summary className="cursor-pointer font-display font-semibold text-white hover:text-volt transition-colors select-none">{title}</summary>
      {hint && <p className="text-body text-xs mt-0.5">{hint}</p>}
      {children}
    </details>
  );
}

export default async function WebsiteSettingsPage({ searchParams }: { searchParams?: Promise<{ brand?: string; theme?: string }> }) {
  const sp = await searchParams;
  const user = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(user.username); // Issue #62/#91: per-admin language for the customizer chrome
  const logoRel = getSetting("brand_logo");
  const faviconRel = getSetting("brand_favicon");
  const announcementEnabled = getSetting("announcement_enabled") === "true";
  const announcementText = getSetting("announcement_text") ?? "";
  const announcementDest = getSetting("announcement_dest") ?? "";
  // Issue #36: resolved header/hero presentation flags drive the form's current-state controls
  const flags = presentationFlags();
  // Trust-bar editor renders only while the public site resolves to the showroom layout.
  const showroomLayout = resolveStorefrontTheme(getSetting(STOREFRONT_THEME_KEY)) === "showroom";
  const hasCustomBanner = fs.existsSync(path.join(process.cwd(), "uploads", "hero.webp"));
  // Huisstijl picker state: each row offers ONLY its own category directory (brand/<slot>);
  // bike/news/block photos stay in their own dirs and are not branding candidates.
  const heroPicked = getSetting("brand_hero") ?? "";
  const currentHeroRel = isBrandMediaRel(heroPicked) ? heroPicked : hasCustomBanner ? "hero.webp" : null;
  const theme = (key: string, fallback: string) => getSetting(key) || fallback;
  // Issue #23 slice 1: the currency selector shows the effective value (settings override, else EUR default)
  const currencySetting = currencyCode();
  // Issue #91: resolved published fx state — only the wizard's publish action writes it
  const fx = resolveStorefrontFx(getSetting);
  // Storefront Appearance Customizer: stored JSON snapshot is the wizard baseline; garbage falls back to defaults.
  let wizardInitial = wizardDefaults();
  try {
    const raw = getSetting(WIZARD_CONFIG_KEY);
    if (raw) wizardInitial = sanitizeWizardConfig(JSON.parse(raw));
  } catch { /* corrupt draft — start from defaults, never break the page */ }
  const storedThemeId = getSetting("storefront_theme");
  if (storedThemeId) wizardInitial.themeId = storedThemeId; // theme choice also lives on its own key (quick picker + wizard write it)
  wizardInitial.effects = { ...fx.config, motionOff: fx.motionOff }; // any previously published fx_* settings seed the wizard (the playground UI is gone — owner decision 2026-12-26)
  wizardInitial.display = sanitizeItemDisplay(getSetting("fx_display")); // item display lives on its own key (same pattern as theme)
  // Step-2 image picks (owner request 2026-12-29): the wizard now manages logo/favicon/banner/footer
  // itself — seed the draft from what is ACTUALLY published right now, so Huisstijl uploads made
  // outside the wizard still show as the current selection instead of "nothing picked".
  wizardInitial.assets.logo = getSetting("brand_logo") || "";
  wizardInitial.assets.favicon = getSetting("brand_favicon") || "";
  wizardInitial.assets.hero = getSetting("brand_hero") || "";
  wizardInitial.assets.footer = getSetting("brand_footer") || "";
  // Wizard step-2 picker candidates: thumbs are REL paths in BrandCandidate — convert to full
  // media URLs here (server-side, BASE_PATH-aware) so client tiles never render a bare relative
  // path that resolves against /admin/... and 404s ("image not found", owner report 2026-12-29).
  const withUrls = (kind: string) => listBrandMedia(kind).map((c) => ({ ...c, thumb: mediaUrl(c.thumb ?? c.rel) }));
  const brandAssets = {
    logo: withUrls("logo"), favicon: withUrls("favicon"), hero: withUrls("hero"), footer: withUrls("footer"),
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Website-instellingen</h1>
        <p className="text-body text-sm mt-1">
          Contactgegevens, socials, branding en kleuren — wijzigingen zijn direct op de website live.
          Laat een tekstveld leeg om terug te val op de standaardwaarde.
        </p>
      </header>

      {/* quick-find: filters the foldable sections below by any text they contain;
          fold/unfold-all toggles every visible section (PersistDisclosure stores each state) */}
      <div className="flex flex-wrap items-center gap-3">
        <SettingsSearch />
        <SettingsFoldControls lang={lang === "en" ? "en" : "nl"} />
      </div>

      {/* ── Group 1: business data ── */}
      <div className="pt-1">
        <h2 id="group-bedrijfsgegevens" className="font-display text-lg font-bold text-white border-b border-edge pb-2 scroll-mt-24">Bedrijfsgegevens</h2>
        <p className="text-xs text-body/60 mt-1">Wie u bent en hoe visitors u bereiken — verschijnt in de footer, metadata en nav.</p>
      </div>

      {/* ── contact & address ── */}
      <Card title="Contact & adres" hint={t(lang, "settings.contactHint")}>
        <form action={saveContactAction} className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Telefoonnummer</label>
            <input name="contact_phone" defaultValue={site.phone} placeholder="+31 6 12345678" className={input} />
          </div>
          <div>
            <label className={label}>WhatsApp (alleen cijfers)</label>
            <input name="contact_whatsapp" defaultValue={site.whatsapp} placeholder="31612345678" className={input} />
          </div>
          <div>
            <label className={label}>E-mailadres</label>
            <input name="contact_email" defaultValue={site.email} placeholder="info@yoursite.nl" className={input} />
          </div>
          <div>
            <label className={label}>Straat + huisnummer</label>
            <input name="address_street" defaultValue={site.address.street} placeholder="Hoofdstraat 1" className={input} />
          </div>
          <div>
            <label className={label}>Postcode</label>
            <input name="address_zip" defaultValue={site.address.zip} placeholder="1234 AB" className={input} />
          </div>
          <div>
            <label className={label}>Plaats <HelpHint text={t(lang, "help.cityAddress")} /></label>
            <input name="address_city" defaultValue={site.address.city} placeholder="Enschede" className={input} />
          </div>
          <div>
            <label className={label}>Land</label>
            <input name="address_country" defaultValue={site.address.country} placeholder="Nederland" className={input} />
          </div>
          <div>
            <label className={label}>KvK-nummer <HelpHint text={t(lang, "help.kvkNumber")} /></label>
            <input name="kvk_number" defaultValue={site.kvk.startsWith("KvK ") ? site.kvk.slice(4) : site.kvk} placeholder="82345678" className={input} />
          </div>
          <div>
            <label className={label}>BTW-identificatienummer <HelpHint text={t(lang, "help.btwId")} /></label>
            <input name="btw_id" defaultValue={site.btw.startsWith("BTW ") ? site.btw.slice(4) : site.btw} placeholder="NL123456789B01" className={input} />
          </div>
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── business profile (issue #23 §1: tagline/city/owner had no UI until now) ── */}
      <Card title="Bedrijfsprofiel" hint="Korte teksten over uw bedrijf — gebruikt in de footer en metadata van de openbare site.">
        <form action={saveContactAction} className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className={label}>Tagline / ondertitel</label>
            <input name="site_tagline" defaultValue={getSetting("site_tagline") ?? ""} placeholder="Motorshop & Workshop" className={input} />
          </div>
          <div>
            <label className={label}>Plaats (tentoonstellocatie) <HelpHint text={t(lang, "help.cityShowroom")} /></label>
            <input name="site_city" defaultValue={getSetting("site_city") ?? ""} placeholder="Enschede" className={input} />
          </div>
          <div>
            <label className={label}>Eigenaar / bedrijfsnaam</label>
            <input name="site_owner" defaultValue={getSetting("site_owner") ?? ""} placeholder="Voor- en achternaam" className={input} />
          </div>
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── socials ── */}
      <Card title="Social media" hint={t(lang, "settings.socialsHint")}>
        <form action={saveSocialsAction} className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Instagram</label>
            <input name="social_instagram" defaultValue={site.socials.instagram} placeholder="https://instagram.com/…" className={input} />
          </div>
          <div>
            <label className={label}>Facebook</label>
            <input name="social_facebook" defaultValue={site.socials.facebook} placeholder="https://facebook.com/…" className={input} />
          </div>
          <div>
            <label className={label}>TikTok</label>
            <input name="social_tiktok" defaultValue={site.socials.tiktok} placeholder="https://tiktok.com/@…" className={input} />
          </div>
          <div>
            <label className={label}>YouTube</label>
            <input name="social_youtube" defaultValue={site.socials.youtube} placeholder="https://youtube.com/@…" className={input} />
          </div>
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── Group 2: public-site appearance ── */}
      <div className="pt-2">
        <h2 id="group-uiterlijk" className="font-display text-lg font-bold text-white border-b border-edge pb-2 scroll-mt-24">Uiterlijk</h2>
        <p className="text-xs text-body/60 mt-1">Thema, homepage-presentatie, huisstijl en kleuren — alleen de openbare site verandert, nooit uw voorraad of admin.</p>
      </div>

      {/* ── announcement strip (issue #38B) — moved here from Bedrijfsgegevens: it is a
          public-site element, not business data (owner audit 2026-12-30). ── */}
      <Card title="Aankondigingsbalk" hint="Verschijnt bovenaan de openbare site en duwt de pagina naar beneden — hij overlayt de navigatie nooit. Laat de bestemming leeg voor een bericht zonder link.">
        <form action={saveAnnouncementAction} className="space-y-3">
          <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
            <input type="checkbox" name="announcement_enabled" value="true" defaultChecked={announcementEnabled} className="h-4 w-4 accent-volt" />
            Toon de aankondiging op de openbare site
          </label>
          <div>
            <label className={label}>Berichttekst</label>
            <input name="announcement_text" defaultValue={announcementText} placeholder="Bijv. kerstactie: 20% korting op alle helmen" className={input} />
          </div>
          <div>
            <label className={label}>Bestemming (optioneel)</label>
            <input name="announcement_dest" defaultValue={announcementDest} placeholder="/motoren of https://…" className={input} />
            <p className="text-xs text-body/60 mt-1">Alleen http(s)-URL's of relatieve paden — javascript:/data:-links worden geweigerd. Een geldige bestemming maakt het bericht zelf klikbaar.</p>
          </div>
          <div>
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── Websitethema: five ONE-CLICK default identities (owner request 2026-12-28). Each tile
          publishes palette + layout + header bundle in a single submit (applyQuickThemeAction); no
          branding asset is touched — logos/banner/favicon/footer are added later under Huisstijl.
          Swatches come from the shared palette library, never literal hex here (golden rule 4). The
          live concept viewer (Appearance customizer) previews the same identities via themeId. ── */}
      <Card title={lang === "en" ? "Website theme" : "Websitethema"} hint={lang === "en" ? "Change the public storefront look without changing your inventory or admin." : "Wijzig de uitstraling van de openbare site zonder je voorraad of beheer te wijzigen."}>
        {sp?.theme === "applied" && (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            {t(lang, "settings.quickApplied")}{" "}
            {/* Themes ship without branding assets — point the owner straight at the upload slots. */}
            <a href="#branding-section" className="underline underline-offset-2 hover:text-white">Naar Huisstijl →</a>
          </p>
        )}
        <p className="text-sm text-body mb-3">{t(lang, "settings.quickNote")}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {THEME_IDENTITIES.map((th) => {
            const stored = getSetting(STOREFRONT_THEME_KEY) ?? "";
            const active = stored ? stored === th.id : th.isDefault; // unset key = classic baseline
            const badgeKeys = [
              th.quick.layout === "showroom" ? "theme.badge.layoutShowroom" : "theme.badge.layoutClassic",
              { solid: "theme.badge.headerSolid", glass: "theme.badge.headerGlass", transparent: "theme.badge.headerTransparent" }[th.quick.headerStyle],
              { strong: "theme.badge.overlayStrong", subtle: "theme.badge.overlaySubtle", none: "theme.badge.overlayNone" }[th.quick.heroOverlay],
            ];
            return (
              <form key={th.id} action={applyQuickThemeAction}
                className={`rounded-xl border p-3 space-y-2 transition-colors ${active ? "border-volt bg-volt/10" : "border-edge bg-panel/40 hover:border-volt/50"}`}>
                <input type="hidden" name={STOREFRONT_THEME_KEY} value={th.id} />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-white text-sm">{t(lang, th.labelKey)}</span>
                  {/* Swatches: page bg · card · accent · button fill — straight from the palette lib */}
                  <span className="flex shrink-0 gap-1" aria-hidden="true">
                    {[th.palette.ink, th.palette.panel, th.palette.volt, th.palette.voltAction].map((c) => (
                      <span key={c} className="h-4 w-4 rounded-full border border-edge" style={{ backgroundColor: c }} />
                    ))}
                  </span>
                </div>
                <p className="text-xs text-body">{t(lang, th.descKey)}</p>
                <div className="flex flex-wrap gap-1.5">
                  {badgeKeys.map((k) => (
                    <span key={k} className="rounded-full border border-edge bg-panel-dim px-2 py-0.5 text-[11px] text-body">{t(lang, k)}</span>
                  ))}
                </div>
                <Button>{active ? t(lang, "settings.quickActive") : t(lang, "settings.quickApply")}</Button>
              </form>
            );
          })}
        </div>
      </Card>

      {/* ── homepage presentation (issue #36) ── */}
      <Card title="Homepage presentatie" hint="Bepaalt de headerbalk en de hero. Standaard = hoe de site er nu uitziet; een leeg tekstveld herstelt de standaardwaarde.">
        <form action={savePresentationAction} className="space-y-4">
          <fieldset>
            <legend className={label}>Headerstijl</legend>
            <div className="grid sm:grid-cols-3 gap-2 text-sm text-body">
              {([["solid", "Solide (standaard)"], ["transparent", "Doorzichtig"], ["glass", "Glas (mat)"]] as const).map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 rounded-xl border border-edge px-3 py-2 cursor-pointer hover:border-volt/60">
                  <input type="radio" name="header_style" value={v} defaultChecked={flags.style === v} className="accent-volt" /> {l}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid sm:grid-cols-2 gap-3 text-sm text-body">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" name="header_sticky" value="on" defaultChecked={flags.sticky} className="h-4 w-4 accent-volt" />
              Header vastzetten tijdens scrollen
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" name="header_scroll_solid" value="on" defaultChecked={flags.scrollSolid} className="h-4 w-4 accent-volt" />
              Solider worden na scrollen (aanbevolen) <HelpHint text={t(lang, "help.headerScrollSolid")} />
            </label>
          </div>
          <fieldset>
            <legend className={label}>Hero-overlay (scrim over de foto)</legend>
            <div className="grid sm:grid-cols-3 gap-2 text-sm text-body">
              {([["strong", "Sterk (standaard)"], ["subtle", "Subtiel"], ["none", "Geen"]] as const).map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 rounded-xl border border-edge px-3 py-2 cursor-pointer hover:border-volt/60">
                  <input type="radio" name="hero_overlay" value={v} defaultChecked={flags.overlay === v} className="accent-volt" /> {l}
                </label>
              ))}
            </div>
            <p className="text-xs text-body/60 mt-1">Een doorzichtige header forceseert altijd minimaal een subtiel scrim — nooit volledig blind over een felle foto.</p>
          </fieldset>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={label}>Herokop (optioneel)</label>
              <input name="hero_title" defaultValue={getSetting("hero_title") ?? ""} placeholder="Leeg = de bestaande hero" className={input} />
            </div>
            <div>
              <label className={label}>Hero-subtekst (optioneel)</label>
              <input name="hero_subtitle" defaultValue={getSetting("hero_subtitle") ?? ""} placeholder="Leeg = geen extra regel" className={input} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={label}>Knop 1 — tekst (optioneel)</label>
              <input name="hero_cta1_label" defaultValue={getSetting("hero_cta1_label") ?? ""} placeholder='Leeg = "Bekijk motoren"' className={input} />
              <label className={`${label} mt-2`}>Knop 1 — bestemming</label>
              <input name="hero_cta1_href" defaultValue={getSetting("hero_cta1_href") ?? ""} placeholder="/motoren of https://…" className={input} />
            </div>
            <div>
              <label className={label}>Knop 2 — tekst (optioneel)</label>
              <input name="hero_cta2_label" defaultValue={getSetting("hero_cta2_label") ?? ""} placeholder='Leeg = "Verkoop je motor"' className={input} />
              <label className={`${label} mt-2`}>Knop 2 — bestemming</label>
              <input name="hero_cta2_href" defaultValue={getSetting("hero_cta2_href") ?? ""} placeholder="/inkoop of https://…" className={input} />
            </div>
          </div>
          <p className="text-xs text-body/60">Ongeldige of lege bestemmingen vallen terug op de standaard — javascript:/data:-links worden bij het opslaan geweigerd.</p>
          {/* Showroom-only: trust bar under the hero. Marker input makes savePresentationAction
              ignore these keys on classic themes (fieldset absent → nothing wiped). */}
          {showroomLayout && (
            <fieldset className="rounded-xl border border-edge p-3 space-y-3">
              <legend className={`${label} px-1`}>Vertrouwensbalk onder de hero (showroom-thema)</legend>
              <input type="hidden" name="trust_form" value="1" />
              <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
                <input type="checkbox" name="trust_enabled" value="on" defaultChecked={String(getSetting("trust_enabled") ?? "on").trim() !== "off"} className="h-4 w-4 accent-volt" />
                Balk tonen onder de banner
              </label>
              <div className="grid sm:grid-cols-3 gap-3">
                {(["trust_1", "trust_2", "trust_3"] as const).map((key, i) => (
                  <div key={key}>
                    <label className={label}>Tekst {i + 1}</label>
                    <input name={key} defaultValue={getSetting(key) ?? ""} maxLength={80}
                      placeholder={["Persoonlijk contact", "Duidelijke prijzen", "Op afspraak in {city}"][i]}
                      className={input} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-body/60">Leeg=veld laat de standaardtekst zien (placeholder). &#123;city&#125; wordt vervangen door de plaats uit Contact &amp; adres.</p>
            </fieldset>
          )}
          <div>
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>


      {/* ── branding: name + logo/favicon/banner, each pickable from the server OR uploadable ── */}
      <Card id="branding-section" title={t(lang, "brand.title")} hint={t(lang, "brand.hint")}>
        {sp?.brand === "error" && (
          <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">{t(lang, "brand.pickError")}</p>
        )}
        {sp?.brand === "deleted" && (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{t(lang, "brand.deleted")}</p>
        )}
        <form action={saveBrandingAction} className="space-y-2">
          <label className={label}>{t(lang, "brand.nameLabel")}</label>
          <input name="site_name" defaultValue={site.name} placeholder="bijv. MotoSchurink of Lego" className={input} />
          <p className="text-xs text-body/60">{t(lang, "brand.nameHelp")}</p>
          <Button>{t(lang, "brand.saveName")}</Button>
        </form>
        <p className="text-xs text-body/60 mb-2">{t(lang, "brand.dims.note")}</p>
        {(
          [
            { kind: "logo", titleTxt: t(lang, "brand.logoLabel"), currentRel: logoRel || null, uploadAction: uploadLogoAction },
            { kind: "favicon", titleTxt: t(lang, "brand.faviconLabel"), currentRel: faviconRel || null, uploadAction: uploadFaviconAction },
            { kind: "hero", titleTxt: t(lang, "brand.bannerLabel"), currentRel: currentHeroRel, uploadAction: uploadBannerAction },
            { kind: "footer", titleTxt: t(lang, "brand.footerLabel"), currentRel: getSetting("brand_footer") || null, uploadAction: uploadFooterAction },
          ] as { kind: string; titleTxt: string; currentRel: string | null; uploadAction: (fd: FormData) => Promise<void> }[]
        ).map((row) => {
          const rowFiles = listBrandMedia(row.kind); // category-isolated: only this slot's dir
          return (
          <div key={row.kind} className="rounded-xl border border-edge bg-panel/40 p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className={label}>{row.titleTxt}</span>
              {row.currentRel && <img src={mediaUrl(row.currentRel)} alt={row.titleTxt} className="h-10 w-10 rounded-lg object-cover border border-edge" />}
            </div>
            {rowFiles.length > 0 ? (
              /* Visual chooser: clicking a thumbnail adopts it instantly — one tiny form per tile
                 (no wrapping form, so the delete ✕ can post beside it), plus its own delete ✕. */
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {rowFiles.map((c) => (
                  <div key={c.rel} className="relative">
                    <form action={pickBrandMediaAction}>
                      <input type="hidden" name="kind" value={row.kind} />
                      <button type="submit" name="file" value={c.rel} title={`${c.label} — ${c.rel}`}
                        className={`w-full rounded-xl border p-1.5 text-left transition-colors ${c.rel === row.currentRel ? "border-volt bg-volt/10" : "border-edge bg-panel/60 hover:border-volt/50"}`}>
                        <img src={mediaUrl(c.thumb ?? c.rel)} alt={c.label} loading="lazy" className="h-16 w-full rounded-lg object-cover border border-edge" />
                        <span className="mt-1 block truncate text-[11px] text-body">
                          {c.label}{c.rel === row.currentRel ? ` · ${t(lang, "brand.currentMark")}` : ""}
                        </span>
                      </button>
                    </form>
                    <BrandDeleteButton action={deleteBrandMediaAction} kind={row.kind} rel={c.rel}
                      confirmText={t(lang, "brand.deleteConfirm")} label={t(lang, "brand.delete")} />
                  </div>
                ))}
              </div>
            ) : (
              /* Empty-slot placeholder: dashed tile with the slot's name and its recommended
                 dimensions inside, so an unconfigured slot reads as "fill me in", not "nothing here". */
              <div className="rounded-xl border border-dashed border-edge bg-panel/30 px-4 py-5 flex items-center gap-3">
                <svg viewBox="0 0 24 24" className="w-8 h-8 shrink-0 text-body/50" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
                <div className="min-w-0">
                  <p className="text-sm text-body truncate">{row.titleTxt}: {t(lang, "brand.noFiles")}</p>
                  <p className="text-xs text-body/60 mt-0.5">{t(lang, `brand.dims.${row.kind}`)}</p>
                </div>
              </div>
            )}
            {/* Owner request 2026-12-28: recommended dimensions per slot — the upload pipeline
                auto-resizes to <=1600x1600 px, so these are "best result" guidance, not limits. */}
            <p className="text-xs text-body/60">{t(lang, `brand.dims.${row.kind}`)}</p>
            {/* No Uploaden button: choosing a file uploads AND applies it immediately. */}
            <BrandAutoUpload action={row.uploadAction} hint={t(lang, "brand.autoUpload")} inputCls={fileBtnCls} />
            {row.kind === "hero" && (row.currentRel ? (
              <form action={resetBannerAction}>
                <button className="w-full px-4 py-2 rounded-xl bg-panel-dim border border-edge hover:border-volt/60 text-white text-sm transition-colors">
                  {t(lang, "brand.resetBanner")}
                </button>
              </form>
            ) : (
              <p className="text-xs text-body/60">{t(lang, "brand.bannerNone")}</p>
            ))}
          </div>
          );
        })}
      </Card>

      {/* ── colors ── */}
      <Card title="Websitekleuren" hint="De accentkleur (knoppen, links) en de achtergrondkleuren van de site.">
        <form action={saveColorsAction} className="grid sm:grid-cols-2 gap-3">
          {([
            ["theme_volt", "Accentkleur"],
            ["theme_ink", "Achtergrond"],
            ["theme_panel", "Kaartkleur"],
            ["theme_edge", "Randkleur"],
          ] as const).map(([key, labelTxt], i) => (
            <div key={key}>
              <label className={label}>{labelTxt} <HelpHint text={t(lang, ["help.colorAccent", "help.colorBackground", "help.colorCard", "help.colorEdge"][i])} /></label>
              <input type="color" name={key} defaultValue={theme(key, "#8b5cf6")}
                className="h-10 w-full rounded-lg border border-edge bg-panel cursor-pointer p-1" />
            </div>
          ))}
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
        {/* Issue #24 §6: curated accent presets — one-click overrides applied
            client-side (localStorage + pre-hydration script in app/layout.tsx) so a
            stored choice never flashes the default palette on reload. Owner report
            2026-12-28: explain what they do BEFORE the buttons, not after. */}
        <p className="text-xs text-body/60 mt-3 mb-2">{t(lang, "colors.presetsNote")}</p>
        <ThemePresets lang={lang} />
      </Card>

      {/* ── Storefront Appearance Customizer: guided 5-step flow (theme → assets → colors → motion → layout)
          with live preview, undo/redo, draft autosave and one publish form ── */}
      <div id="wizard" className="scroll-mt-24">
        <Card title={t(lang, "settings.customizerTitle")} hint="Begeleide 5-staps wizard: thema → brand → kleuren → beweging → lay-out. Publiceren is één bewuste actie.">
          <StorefrontWizard
            initial={wizardInitial}
            lang={lang}
            basePath={BASE_PATH}
            onPublish={saveStorefrontWizardAction}
            onReset={resetStorefrontWizardAction}
            brandAssets={brandAssets}
            onUploadAsset={uploadWizardAssetAction}
          />
        </Card>
      </div>

      {/* ── Group 3: everything else ── */}
      <div className="pt-2">
        <h2 id="group-overig" className="font-display text-lg font-bold text-white border-b border-edge pb-2 scroll-mt-24">Overig</h2>
        <p className="text-xs text-body/60 mt-1">Module-toggle, valuta, factuur-standaarden en de initiële setup.</p>
      </div>

      {/* ── module toggles (issue #23 §1) ── */}
      <Card title="Modules" hint="Verberg onderdelen van de openbare site — aangevinkt = verborgen, niet aangevinkt = zichtbaar (standaard). De 'Aankondigingsbalk'-toggle hier verbergt de balk volledig, ook wanneer hij onder Uiterlijk › Aankondigingsbalk is ingeschakeld; die kaart regelt alleen de inhoud en het aan/uit van het bericht zelf.">
        <form action={saveModulesAction} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="inkoop" value="true" defaultChecked={isModuleDisabled("inkoop")} className="h-4 w-4 accent-volt" />
              Verberg inkoopformulier (verkoopmodaliteit)
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="nieuws" value="true" defaultChecked={isModuleDisabled("nieuws")} className="h-4 w-4 accent-volt" />
              Verberg nieuwsfeed op de homepage
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="blocks" value="true" defaultChecked={isModuleDisabled("blocks")} className="h-4 w-4 accent-volt" />
              Verberg homepage-blokken
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="announcement" value="true" defaultChecked={isModuleDisabled("announcement")} className="h-4 w-4 accent-volt" />
              Verberg aankondigingsbalk
            </label>
          </div>
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>
      {/* ── currency (issue #23 slice 1) ── */}
      <Card title="Valuta" hint="Hoe bedragen in de admin en op de openbare site worden getoond. Bestaande bedragen blijven onveranderd — dit past alleen de weergave aan.">
        <form action={saveCurrencyAction} className="flex flex-wrap items-end gap-3">
          <div className="min-w-44 flex-1">
            <label className={label}>Valuta</label>
            <select name="currency_code" defaultValue={currencySetting} className={input}>
              {["EUR","USD","GBP","CHF","CAD","AUD","NZD","SEK","NOK","DKK","PLN","CZK"].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <Button>Opslaan</Button>
        </form>
      </Card>

      {/* ── business defaults (issue #23 §1: pre-fill the invoice form on a fresh profile) ── */}
      <Card title="Standaardwaarden factuur" hint="Worden als standaardwaarde ingevuld in het factuurformulier op /admin/service; laat leeg voor het huidige standaardgedrag.">
        <form action={saveBusinessDefaultsAction} className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className={label}>BTW-tarief (%) <HelpHint text={t(lang, "help.vatRate")} /></label>
            <input name="default_vat_rate" type="number" min="0" max="100" step="0.1" defaultValue={getSetting("default_vat_rate") ?? ""} placeholder="21" className={input} />
          </div>
          <div>
            <label className={label}>Factuurnummer-prefix <HelpHint text={t(lang, "help.invoicePrefix")} /></label>
            <input name="invoice_number_prefix" maxLength={12} defaultValue={getSetting("invoice_number_prefix") ?? ""} placeholder="F-2026-" className={input} />
          </div>
          <div>
            <label className={label}>Betalingstermen</label>
            <select name="default_payment_terms" defaultValue={getSetting("default_payment_terms") ?? ""} className={input}>
              <option value="">— geen standaard —</option>
              <option value="14">14 dagen</option>
              <option value="30">30 dagen</option>
              <option value="60">60 dagen</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── first-run setup wizard (issue #23 §1) ── */}
      <Card title="Installatiewizard" hint="Doorloop in vijf stappen de basisgegevens van uw bedrijf — later altijd te wijzigen via deze pagina.">
        {(() => {
          const done = (getSetting("setup_completed") ?? "").trim() !== "";
          return done ? (
            <div className="space-y-3">
              {/* Clarified copy (was "u kunt hieronder blijven aanpassen" — read as 'wizard steps below',
                  but nothing renders inside this card): point at WHERE the data lives instead. */}
              <p className="text-xs text-body/60">Setup is al afgerond. Bedrijfsnaam, contactgegevens, adres en openingstijden wijzig je in de kaarten op deze pagina.</p>
              <form action={reopenWizardAction}>
                <Button variant="ghost" type="submit">Installatiewizard heropenen</Button>
              </form>
            </div>
          ) : (
            <Link href="/admin/setup" className={`${btnCls} inline-block`}>{t(lang, "settings.runWizard")}</Link>
          );
        })()}
      </Card>


    </div>
  );
}
