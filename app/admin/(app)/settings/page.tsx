import fs from "node:fs";
import path from "node:path";
import { site } from "@/lib/site";
import { currencyCode } from "@/lib/format";
import { getSetting } from "@/lib/db";
import { presentationFlags } from "@/lib/presentation";
import { mediaUrl } from "@/lib/urls";
import {
  saveAnnouncementAction,
  saveBrandingAction,
  saveColorsAction,
  saveContactAction,
  saveSocialsAction,
  resetBannerAction,
  uploadBannerAction,
  uploadFaviconAction,
  uploadLogoAction,
  savePresentationAction,
  saveCurrencyAction,
} from "./actions";

export const dynamic = "force-dynamic"; // always read live settings, never a build-time snapshot

const input =
  "w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none";
const label = "text-xs uppercase tracking-wider text-body mb-1 block";
const btn =
  "px-6 py-3 rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors";
const fileBtn =
  "text-sm text-body file:mr-3 file:rounded-lg file:border-0 file:bg-volt/15 file:px-3 file:py-2 file:text-volt hover:file:bg-volt/25";

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-edge bg-panel/40 p-5 space-y-3">
      <div>
        <h2 className="font-display font-semibold text-white">{title}</h2>
        {hint && <p className="text-body text-xs mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default function WebsiteSettingsPage() {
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

  return (
    <div className="max-w-3xl space-y-6">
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
            <label className={label}>KvK-nummer</label>
            <input name="kvk_number" defaultValue={site.kvk.startsWith("KvK ") ? site.kvk.slice(4) : site.kvk} placeholder="82345678" className={input} />
          </div>
          <div>
            <label className={label}>BTW-identificatienummer</label>
            <input name="btw_id" defaultValue={site.btw.startsWith("BTW ") ? site.btw.slice(4) : site.btw} placeholder="NL123456789B01" className={input} />
          </div>
          <div className="sm:col-span-2">
            <button className={btn}>Opslaan</button>
          </div>
        </form>
      </Card>

      {/* ── socials ── */}
      <Card title="Social media" hint="Links shown in the footer — use a full URL including https://">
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
            <button className={btn}>Opslaan</button>
          </div>
        </form>
      </Card>

      {/* ── announcement strip (issue #38B) ── */}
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
            <button className={btn}>Opslaan</button>
          </div>
        </form>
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
            <button className={btn}>Opslaan</button>
          </div>
        </form>
      </Card>

      {/* ── branding: name, logo, favicon, banner ── */}
      <Card title="Huisstijl" hint="Elke upload hoort bij een eigen opslaanknop — wijzigen kan los van elkaar.">
        <div className="grid sm:grid-cols-2 gap-4">
          <form action={saveBrandingAction} className="space-y-2">
            <label className={label}>Website naam</label>
            <input name="site_name" defaultValue={site.name} className={input} />
            <button className={btn}>Naam opslaan</button>
          </form>
          <form action={uploadLogoAction} className="space-y-2">
            <label className={label}>Logo (header en voettekst)</label>
            <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtn} />
            {logoRel && <img src={mediaUrl(logoRel)} alt="Huidig logo" className="h-10 w-10 rounded-full object-cover border border-edge" />}
            <button className={btn}>Logo uploaden</button>
          </form>
          <form action={uploadFaviconAction} className="space-y-2">
            <label className={label}>Favicon (browser tab)</label>
            <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtn} />
            {faviconRel && <img src={mediaUrl(faviconRel)} alt="Huidig favicon" className="h-10 w-10 rounded-full object-cover border border-edge" />}
            <button className={btn}>Favicon uploaden</button>
          </form>
          <div className="space-y-2">
            <form action={uploadBannerAction} className="space-y-2">
              <label className={label}>Bannervermelding (homepage)</label>
              <input type="file" name="file" accept="image/png, image/jpeg, image/webp" className={fileBtn} />
              {hasCustomBanner && <p className="text-xs text-volt">Aangepaste bannervermelding actief</p>}
              <button className={btn}>Banner uploaden</button>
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
      <Card title="Websitekleuren" hint="De accentkleur (knoppen, links) en de achtergrondkleuren van de site.">
        <form action={saveColorsAction} className="grid sm:grid-cols-2 gap-3">
          {([
            ["theme_volt", "Accentkleur"],
            ["theme_ink", "Achtergrond"],
            ["theme_panel", "Kaartkleur"],
            ["theme_edge", "Randkleur"],
          ] as const).map(([key, labelTxt]) => (
            <div key={key}>
              <label className={label}>{labelTxt}</label>
              <input type="color" name={key} defaultValue={theme(key, "#8b5cf6")}
                className="h-10 w-full rounded-lg border border-edge bg-panel cursor-pointer p-1" />
            </div>
          ))}
          <div className="sm:col-span-2">
            <button className={btn}>Opslaan</button>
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
          <button className={btn}>Opslaan</button>
        </form>
      </Card>
    </div>
  );
}
