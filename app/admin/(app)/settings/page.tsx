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
import { isModuleDisabled } from "@/lib/modules";
import {
  saveAnnouncementAction,
  saveBrandingAction,
  saveStorefrontThemeAction,
  saveColorsAction,
  saveContactAction,
  saveSocialsAction,
  resetBannerAction,
  uploadBannerAction,
  uploadFaviconAction,
  uploadLogoAction,
  savePresentationAction,
  saveCurrencyAction,
  saveBusinessDefaultsAction,
  saveModulesAction,
  saveStorefrontFxAction,
  resetStorefrontFxAction,
  saveStorefrontWizardAction,
  resetStorefrontWizardAction,
} from "./actions";
import { StorefrontPlayground } from "@/components/StorefrontPlayground";
import { StorefrontWizard } from "@/components/StorefrontWizard";
import { BASE_PATH } from "@/lib/absPath";
import { resolveStorefrontTheme, STOREFRONT_THEME_KEY } from "@/lib/storefront-theme";
import { resolveStorefrontFx } from "@/lib/storefront-playground";
import { WIZARD_CONFIG_KEY, sanitizeItemDisplay, sanitizeWizardConfig, wizardDefaults } from "@/lib/storefront-wizard";

export const dynamic = "force-dynamic"; // always read live settings, never a build-time snapshot

import { inputCls as input, labelCls as label, btnCls, fileBtnCls, cardCls } from "@/lib/ui"; // issue #69: cardCls now canonical too
import { Button } from "@/components/ui";
import { ThemePresets } from "@/components/ThemePresets";

function Card({ title, hint, children, collapsible, id }: { title: string; hint?: string; children: React.ReactNode; collapsible?: boolean; id?: string }) {
  // Issue #24 §4 (progressive disclosure): non-essential groups collapse behind a
  // <details><summary> so required settings (contact, site identity) stay visible.
  // id: anchor target — the storefront wizard's "uploads beheren" button scrolls here
  // (scroll-mt keeps the section clear of the sticky admin bar).
  if (collapsible) return (
    // data-persist: PersistDisclosure keeps this panel open across saves/reloads — the owner
    // asked that saving never folds away the panel they are working in.
    <details data-persist id={id} className={`${cardCls}${id ? " scroll-mt-24" : ""}`}>
      <summary className="cursor-pointer font-display font-semibold text-white hover:text-volt transition-colors select-none">{title}</summary>
      {hint && <p className="text-body text-xs mt-0.5">{hint}</p>}
      {children}
    </details>
  );
  return (
    <section id={id} className={`${cardCls}${id ? " scroll-mt-24" : ""}`}>
      <div>
        <h2 className="font-display font-semibold text-white">{title}</h2>
        {hint && <p className="text-body text-xs mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function WebsiteSettingsPage() {
  const user = await requireAreaPage("settings"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(user.username); // Issue #62/#91: per-admin language for playground chrome
  const logoRel = getSetting("brand_logo");
  const faviconRel = getSetting("brand_favicon");
  const announcementEnabled = getSetting("announcement_enabled") === "true";
  const announcementText = getSetting("announcement_text") ?? "";
  const announcementDest = getSetting("announcement_dest") ?? "";
  // Issue #36: resolved header/hero presentation flags drive the form's current-state controls
  const flags = presentationFlags();
  const hasCustomBanner = fs.existsSync(path.join(process.cwd(), "uploads", "hero.webp"));
  const theme = (key: string, fallback: string) => getSetting(key) || fallback;
  // Issue #23 slice 1: the currency selector shows the effective value (settings override, else EUR default)
  const currencySetting = currencyCode();
  // Issue #91: resolved published fx state — experimenting never writes, only the publish form does
  const fx = resolveStorefrontFx(getSetting);
  // Storefront Appearance Customizer: stored JSON snapshot is the wizard baseline; garbage falls back to defaults.
  let wizardInitial = wizardDefaults();
  try {
    const raw = getSetting(WIZARD_CONFIG_KEY);
    if (raw) wizardInitial = sanitizeWizardConfig(JSON.parse(raw));
  } catch { /* corrupt draft — start from defaults, never break the page */ }
  const storedThemeId = getSetting("storefront_theme");
  if (storedThemeId) wizardInitial.themeId = storedThemeId; // theme choice also lives on its own key (playground writes it)
  wizardInitial.effects = { ...fx.config, motionOff: fx.motionOff }; // playground-published effects are the wizard's starting point
  wizardInitial.display = sanitizeItemDisplay(getSetting("fx_display")); // item display lives on its own key (same pattern as theme)

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Website-instellingen</h1>
        <p className="text-body text-sm mt-1">
          Contactgegevens, socials, branding en kleuren — wijzigingen zijn direct op de website live.
          Laat een tekstveld leeg om terug te val op de standaardwaarde.
        </p>
      </header>

      {/* ── contact & address ── */}
      <Card title="Contact & adres" hint="This info shows in the nav bar, contact page and footer.">
        <form action={saveContactAction} className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Telefoonnummer</label>
            <input name="contact_phone" defaultValue={site.phone} placeholder="+31 6 12345678" className={input} />
          </div>
          <div>
            <label className={label}>WhatsApp (cijfers only)</label>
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
            <label className={label}>Plaats</label>
            <input name="address_city" defaultValue={site.address.city} placeholder="Enschede" className={input} />
          </div>
          <div>
            <label className={label}>Land</label>
            <input name="address_country" defaultValue={site.address.country} placeholder="Nederland" className={input} />
          </div>
          <div>
            <label className={label}>KvK-nummer</label>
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
            <label className={label}>Plaats (tentoonstellocatie)</label>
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
      <Card collapsible title="Social media" hint="Links shown in the footer — use a full URL including https://">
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

      {/* ── announcement strip (issue #38B) ── */}
      <Card collapsible title="Aankondigingsbalk" hint="Verschijnt bovenaan de openbare site en duwt de pagina naar beneden — hij overlayt de navigatie nooit. Laat de bestemming leeg voor een bericht zonder link.">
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

      <Card title={lang === "en" ? "Storefront theme" : "Websitethema"} hint={lang === "en" ? "Change the public storefront layout without changing your inventory or admin." : "Wijzig de uitstraling van de openbare site zonder je voorraad of beheer te wijzigen."}>
        <form action={saveStorefrontThemeAction} className="space-y-3">
          <label htmlFor="storefront-theme" className={label}>{lang === "en" ? "Layout" : "Ontwerp"}</label>
          <select id="storefront-theme" name={STOREFRONT_THEME_KEY} defaultValue={resolveStorefrontTheme(getSetting(STOREFRONT_THEME_KEY))} className={input}>
            <option value="classic">{lang === "en" ? "Classic (current layout)" : "Klassiek (huidige indeling)"}</option>
            <option value="showroom">MotoSchurink — Showroom</option>
          </select>
          <p className="text-sm text-body">{lang === "en" ? "Showroom: a cinematic hero, sporty typography, a static inventory grid and focused contact buttons. Your custom logo and hero upload still take priority." : "Showroom: een beeldvullende hero, sportieve typografie, een vast voorraadraster en duidelijke contactknoppen. Je eigen logo en banner blijven voorrang houden."}</p>
          <Button>{lang === "en" ? "Publish theme" : "Thema publiceren"}</Button>
        </form>
      </Card>

      {/* ── homepage presentation (issue #36) ── */}
      <Card collapsible title="Homepage presentatie" hint="Bepaalt de headerbalk en de hero. Standaard = hoe de site er nu uitziet; een leeg tekstveld herstelt de standaardwaarde.">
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
            <label className="flex items-center gap-2 cursor-pointer" title="Alleen relevant bij een doorzichtige of glazen header">
              <input type="checkbox" name="header_scroll_solid" value="on" defaultChecked={flags.scrollSolid} className="h-4 w-4 accent-volt" />
              Solider worden na scrollen (aanbevolen)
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
            <p className="text-xs text-body/60 mt-1">Een doorzichtige header forceseert altijd minimaal een subtiel scrim — nooit completely blind over een felle foto.</p>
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
          <div>
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>

      {/* ── branding: name, logo, favicon, banner ── */}
      <Card id="branding-section" title="Huisstijl" hint="Elke upload hoort bij een eigen opslaanknop — wijzigen kan los van elkaar.">
        <div className="grid sm:grid-cols-2 gap-4">
          <form action={saveBrandingAction} className="space-y-2">
            <label className={label}>Website naam</label>
            <input name="site_name" defaultValue={site.name} placeholder="bijv. MotoSchurink of Lego" className={input} />
            <p className="text-xs text-body/60">Deze naam verschijnt bovenin de admin-header, op de inlogpagina en in de browser-tab — vul hier de naam van wat je verkoopt in.</p>
            <Button>Naam opslaan</Button>
          </form>
          <form action={uploadLogoAction} className="space-y-2">
            <label className={label}>Logo (header en voettekst)</label>
            <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtnCls} />
            {logoRel && <img src={mediaUrl(logoRel)} alt="Huidig logo" className="h-10 w-10 rounded-full object-cover border border-edge" />}
            <Button>Logo uploaden</Button>
          </form>
          <form action={uploadFaviconAction} className="space-y-2">
            <label className={label}>Favicon (browser tab)</label>
            <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtnCls} />
            {faviconRel && <img src={mediaUrl(faviconRel)} alt="Huidig favicon" className="h-10 w-10 rounded-full object-cover border border-edge" />}
            <Button>Favicon uploaden</Button>
          </form>
          <div className="space-y-2">
            <form action={uploadBannerAction} className="space-y-2">
              <label className={label}>Bannervermelding (homepage)</label>
              <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtnCls} />
              {hasCustomBanner && <p className="text-xs text-volt">Aangepaste bannervermelding actief</p>}
              <Button>Banner uploaden</Button>
            </form>
            {hasCustomBanner ? (
              <form action={resetBannerAction}>
                <button className="w-full px-4 py-2 rounded-xl bg-panel-dim border border-edge hover:border-volt/60 text-white text-sm transition-colors">
                  Standaardbanner herstellen
                </button>
              </form>
            ) : (
              <p className="text-xs text-body/60">Geen aangepaste bannervermelding — de standaardbanner wordt getoond.</p>
            )}
          </div>
        </div>
      </Card>

      {/* ── colors ── */}
      <Card collapsible title="Websitekleuren" hint="De accentkleur (knoppen, links) en de achtergrondkleuren van de site.">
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
            stored choice never flashes the default palette on reload. */}
        <ThemePresets />
      </Card>

      {/* ── currency (issue #23 slice 1) ── */}
      <Card collapsible title="Valuta" hint="Hoe bedragen in de admin en op de openbare site worden getoond. Bestaande bedragen blijven onveranderd — dit past alleen de weergave aan.">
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
      <Card collapsible title="Standaardwaarden factuur" hint="Worden als standaardvalues in het factuurformulier op /admin/service geplaatst; laat leeg voor de huidige standaardgedraging.">
        <form action={saveBusinessDefaultsAction} className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className={label}>BTW-tarief (%) <HelpHint text={t(lang, "help.vatRate")} /></label>
            <input name="default_vat_rate" type="number" min="0" max="100" step="0.1" defaultValue={getSetting("default_vat_rate") ?? ""} placeholder="21" className={input} />
          </div>
          <div>
            <label className={label}>Factuurnummer-prefix</label>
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
            <p className="text-xs text-body/60">Setup is al afgerond — u kunt hieronder blijven aanpassen.</p>
          ) : (
            <Link href="/admin/setup" className={`${btnCls} inline-block`}>Run setup wizard</Link>
          );
        })()}
      </Card>

      {/* ── module toggles (issue #23 §1) ── */}
      <Card title="Modules" hint="Verberg onderdelen van de openbare site — aangevinkt = verborgen. Standaard zijn alles aan.">
        <form action={saveModulesAction} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="inkoop" value="true" defaultChecked={isModuleDisabled("inkoop")} className="h-4 w-4 accent-volt" />
              Inkoopformulier (verkoopmodaliteit)
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="nieuws" value="true" defaultChecked={isModuleDisabled("nieuws")} className="h-4 w-4 accent-volt" />
              Nieuwsfeed op de homepage
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="blocks" value="true" defaultChecked={isModuleDisabled("blocks")} className="h-4 w-4 accent-volt" />
              Homepage-blokken
            </label>
            <label className="flex items-center gap-2 text-sm text-body cursor-pointer">
              <input type="checkbox" name="announcement" value="true" defaultChecked={isModuleDisabled("announcement")} className="h-4 w-4 accent-volt" />
              Aankondigingsbalk
            </label>
          </div>
          <div className="sm:col-span-2">
            <Button>Opslaan</Button>
          </div>
        </form>
      </Card>
      {/* ── Storefront Appearance Customizer: guided 5-step flow (theme → assets → colors → motion → layout)
          with live preview, undo/redo, draft autosave and one publish form ── */}
      <div id="wizard" className="scroll-mt-24">
        <Card title="Storefront appearance — customizer" hint="Begeleide 5-staps wizard: thema → brand → kleuren → beweging → lay-out. Publiceren is één bewuste actie.">
          <StorefrontWizard
            initial={wizardInitial}
            lang={lang}
            basePath={BASE_PATH}
            onPublish={saveStorefrontWizardAction}
            onReset={resetStorefrontWizardAction}
          />
        </Card>
      </div>
      {/* ── issue #91: storefront appearance playground (live preview, publish/reset). Now the advanced
          sandbox under the wizard — data-persist keeps it open across saves per the owner's request. ── */}
      <Card collapsible title="Storefront appearance — playground (geavanceerd)" hint="Experimenteer met achtergrond, diepte en beweging — publiceren is een bewuste actie.">
        <div id="fx" className="space-y-3">
          <p className="text-xs text-body/70">{/* labels render through the playground's own t(lang,…) chrome */}</p>
          <StorefrontPlayground
            initial={fx.config}
            initialMotionOff={fx.motionOff}
            initialTheme={getSetting("storefront_theme") ?? ""}
            lang={lang}
            onPublish={saveStorefrontFxAction}
            basePath={BASE_PATH}
          />
          <div className="border-t border-edge/60 pt-3">
            <form action={resetStorefrontFxAction}>
              <Button type="submit">Reset to defaults</Button>
            </form>
          </div>
        </div>
      </Card>
    </div>
  );
}
