
/**
 * Issue #40: visitor-facing language for the public website.
 *
 * Unlike the per-admin shell language (#41, lib/admin-i18n.ts), this is a
 * PER-VISITOR preference stored in a cookie (`ms_locale`), not a user column
 * and not a global site setting — visitors choose independently of each other
 * and of the back-office language. Resolution order: cookie value → default
 * ("nl"). No geolocation sniffing (unreliable, and the issue forbids forcing a
 * language on first-time visitors).
 *
 * Every public string resolves through t() with a Dutch fallback, mirroring
 * the admin-i18n pattern: an unknown locale or missing key can never blank
 * the page, it degrades to Dutch.
 */

export const PUBLIC_LANGS = ["nl", "en"] as const;
export type PublicLang = (typeof PUBLIC_LANGS)[number];

const LOCALE_COOKIE = "ms_locale";
const MAX_AGE = 60 * 60 * 24 * 365; // 1 year — preference persists between visits

/** Validate + normalize an untrusted locale value; anything else falls back to Dutch. */
export function normalizePublicLang(value: unknown): PublicLang {
  return value === "en" ? "en" : "nl";
}

/**
 * Load next/headers lazily: under plain node (test harnesses, scripts) this
 * checkout has no exports map and ESM resolution of bare specifiers can fail,
 * while inside the Next runtime the dynamic import resolves against the
 * request-scoped bundler. Either way a failure must never blank a page.
 */
async function loadRequestCookies(): Promise<{ get(name: string): { value?: string } | undefined } | null> {
  try {
    const mod = (await import("next/headers")) as { cookies(): Promise<{ get(name: string): { value?: string } | undefined }> };
    return await mod.cookies();
  } catch {
    return null; // outside a request context (build, tests, standalone scripts)
  }
}

/** Read the visitor's locale from the cookie (server components / actions only). */
export async function getPublicLang(): Promise<PublicLang> {
  try {
    const jar = await loadRequestCookies();
    return normalizePublicLang(jar?.get(LOCALE_COOKIE)?.value);
  } catch {
    return "nl"; // pages rendered outside a request context (build, tests) default to Dutch
  }
}

export const COOKIE_NAME = LOCALE_COOKIE;
export const COOKIE_MAX_AGE = MAX_AGE;

type Dict = Record<string, string>;

/**
 * Translation dictionaries. `en` must contain every key that `nl` has — the
 * completeness test (scripts/test-locales.mjs) enforces it so a half-finished
 * translation shows Dutch rather than a raw key. Keys are namespaced by page
 * or component; keep them sorted-ish per block so diffs stay reviewable.
 */
const NL: Dict = {
  // chrome / navigation (components/Nav.tsx)
  "nav.home": "Home",
  "nav.bikes": "Motoren",
  "nav.buy": "Inkoop",
  "nav.service": "Service",
  "nav.contact": "Contact",
  "nav.mobileCta": "Motoren",
  "nav.ariaHome": "{site} — home",

  // language switcher (components/LangSwitch.tsx)
  "lang.label": "Taal",
  "lang.nl": "NL",
  "lang.en": "EN",
  "lang.switchTo": "Wissel naar {lang}",

  // footer (components/Footer.tsx)
  "footer.nav": "Navigatie",
  "footer.bikes": "Motoren te koop",
  "footer.buy": "Inkoop",
  "footer.service": "Onderhoud",
  "footer.about": "Over {site}",
  "footer.contact": "Contact",
  "footer.hours": "Openingstijden",
  "footer.newsletter": "Nieuwsbrief",
  "footer.newsletterBlurb": "Ontvang updates over nieuwe motoren in voorraad — spamvrij, uitschrijven kan altijd.",
  "footer.privacy": "Privacyverklaring",
  "footer.terms": "Algemene voorwaarden",

  // cookie notice (components/CookieNotice.tsx)
  "cookie.text": "Deze site gebruikt functionele cookies om te werken (sessie, voorraad, inkoopformulier). Geen trackingcookies zonder jouw toestemming.",
  "cookie.accept": "Begrepen",
  "cookie.privacy": "Privacyverklaring",

  // whatsapp bubble (components/FloatingWhatsApp.tsx)
  "whatsapp.message": "Hallo, ik heb een vraag voor {site}.",
  "whatsapp.label": "Stuur {site} een WhatsApp-bericht",
  "whatsapp.title": "Chat met ons via WhatsApp",
  "whatsapp.button": "Chat op WhatsApp",

  // shared bike parts (components/BikeParts.tsx)
  "bike.status.available": "Beschikbaar",
  "bike.status.reserved": "Gereserveerd",
  "bike.status.sold": "Verkocht",
  "bike.priceOnRequest": "Prijs op aanvraag",
  "bike.sellQuick": "Verkoop je motor via Inkoop",
  "bike.askWhatsApp": "Vraag {model} op via WhatsApp",
  "bike.specsTitle": "Kenmerken",
  "bike.brandYear": "Merk, bouwjaar",
  "bike.mileages": "Kilometerstanden",
  "bike.engine": "Motorinhoud",
  "bike.frame": "Frame-nummer",
  "bike.owners": "Aantal eigenaren",
  "bike.ptWeight": "PTY-gewicht",
  "bike.partsCount": "Aantal onderdelen",
  "bike.consumptionSummary": "Energieverbruik",
  "bike.frameId": "Frame-nummer",
  "bike.notAvailableShort": "Undisclosed",
  "bike.noPartsShort": "Nog geen onderdelen geregistreerd",
  "bike.photoPending": "Foto volgt",

  // homepage (app/(public)/page.tsx)
  "home.heroAlt": "Voorbeeld van een te koop staande motor bij {site}",
  "home.showAllBikes": "Toon alle motoren",
  "home.heroPoint1": "Nieuwe en tweedehands motoren",
  "home.heroPoint2": "Kopen, inruilen en part-exchange",
  "home.heroPoint3": "Snelle levering overal in Nederland",
  "home.showAllBikesCta": "Toon alle motoren ({count})",
  "home.heroBody": "{site} is dé specialist in motorverkoop, inruil en part-exchange. Of je nu op zoek bent naar je droommotor of je huidige machine wilt inruilen — wij regelen alles. Professionele waardebepaling, eerlijke prijzen, geen rompslomp.",
  "home.contactDefault": "Contact via telefoon, e-mail of WhatsApp — we reageren snel.",
  "home.recentSales": "Recent verkocht",
  "home.viewAll": "Bekijk alles →",
  "home.noSales": "Op dit moment zijn er geen recent verkochte motoren.",
  "home.visited": "Recent bekeken",
  "home.cars": "Andere modellen",
  "home.delivery": "Overal in NL",
  "home.partExplain": "Part-exchange mogelijk — ruil je huidige motor in.",
  "home.explainedDirect": "Direct contact met de eigenaar",
  "home.whyMoto": "Why buy at MotoSchurink?",
  "home.whyMotoBody": "Van part-exchange tot gefinancierde levering — alles loopt via onze eigen werkplaats, en elke motor wordt van voor tot achter gecontroleerd voordat deze te koop staat.",
  "home.noBikes": "Op dit moment zijn er geen motoren beschikbaar — kom later terug of bel ons voor een inkoopaanvraag.",
  "home.lastSold": "Laatst verkocht",
  "home.news": "Laatste nieuws",
  "home.noNews": "Op dit moment zijn er geen nieuwsupdates.",
  "home.services": "Onze diensten",
  "home.serviceBuy": "Kopen",
  "home.serviceBuyDesc": "Goed onderhouden motoren van directe verkopers, volledig gecontroleerd voor verkoop, met garantie.",
  "home.serviceSell": "Verkoop & part-exchange",
  "home.serviceSellDesc": "Nieuwe motor gekocht? Wij regelen de inruil van je oude motor — voordelig en eerlijk.",
  "home.serviceRepair": "Reparatie & onderhoud",
  "home.serviceRepairDesc": "Professionele werkplaats met ons eigen personeel en merkoriginal onderdelen: diagnostisch werk, onderhoud en reparaties.",
  "home.contact": "Neem contact op",
  "home.contactBody": "Ben je op zoek naar een motor, of heb je een motor die je wilt inruilen? Neem contact met ons op — we reageren snel en betrouwbaar.",
  "home.phoneEmail": "Telefoon of e-mail:",
  "home.whatsapp": "WhatsApp is de snelste manier:",

  // motorcycles listing (app/(public)/motoren/page.tsx)
  "bikes.title": "Motoren te koop",
  "bikes.subtitle": "Blader door onze voorraad — elke motor wordt door een monteur geïnspecteerd voordat deze te koop komt. Kun je niet vinden wat je zoekt? Neem gerust contact met ons op.",
  "bikes.searchModel": "Zoek model…",
  "bikes.searchNoResults": "Geen overeenkomende modellen gevonden — pas je zoekopdracht aan de linkerkant aan.",
  "bikes.noBikes": "Op dit moment zijn er geen motoren in voorraad — kom later terug of stuur ons een inkoopaanvraag en wij regelen wel een motor voor je.",
  "bikes.noBikesBody": "Een part-exchange is vaak de oplossing: stuur ons je huidige motor, wij waarderen die, daarna kun je het bedrag inbrengen in je nieuwe motor.",
  "bikes.arriveSoon": "Nieuwe voorraad onderweg — elke week komt er een nieuwe motor binnen; contacteer ons om op de lijst te komen.",
  "bikes.prev": "‹ Vorige",
  "bikes.next": "Volgende ›",
  "bikes.sort.newest": "Newest",
  "bikes.sort.priceAsc": "Prijs ↑",
  "bikes.sort.priceDesc": "Prijs ↓",
  "bikes.sort.yearAsc": "Bouwjaar ↑",
  "bikes.sort.yearDesc": "Bouwjaar ↓",
  "bikes.sort.kmAsc": "Kilometertal ↑",
  "bikes.sort.kmDesc": "Kilometertal ↓",

  // motorcycle detail (app/(public)/motoren/[slug]/page.tsx)
  "detail.specs": "Characteristics",
  "detail.brandYear": "Merk, bouwjaar",
  "detail.mileages": "Mileage",
  "detail.engine": "Cilinderinhoud",
  "detail.power": "Power",
  "detail.frame": "Frame-nummer",
  "detail.owners": "Aantal eigenaren",
  "detail.ptWeight": "PTY-gewicht",
  "detail.partCount": "Aantal onderdelen",
  "detail.consumption": "Energie-label",
  "detail.registeredNow": "Momenteel ingeschreven — inruil mogelijk",
  "detail.confirmPrice": "Bevestig de gevraagde prijs",
  "detail.askEmail": "Stel een vraag per e-mail",
  "detail.whatsapp": "WhatsApp ons over deze motor",
  "detail.scheduleCall": "Plan een afspraak om langs te komen",
  "detail.owner": "Seller",
  "detail.ownerNote": "Meestal bereikbaar per telefoon of e-mail. Lieft WhatsApp? Klik op de knop hieronder en wij openen direct een chat met onze eigenaar.",
  "detail.contactOwner": "Contact via WhatsApp",
  "detail.title": "{make} {model} — buy at {site}",
  "detail.notFoundTitle": "Niet gevonden",
  "detail.defaultSeoDesc": "Bekijk deze motor in onze online shop — geen kosten, direct van de eigenaar.",

  // purchase form (app/(public)/inkoop)
  "inkoop.title": "Verkoop je motor aan {site}",
  "inkoop.intro": "Vul hieronder je gegevens in — binnen 1 werkdag krijg je van ons een eerlijke bodemprijs, zonder verplichtingen. Geen rompslomp, geen verborgen kosten.",
  "inkoop.trust1": "Gratis waardebepaling (vrijblijvend)",
  "inkoop.trust2": "Directe afwikkeling via bankoverschrijving",
  "inkoop.trust3": "Geen verborgen kosten — kopen en verkopen is gratis",
  "inkoop.steps.title": "Hoe het werkt",
  "inkoop.steps.step1": "Vul je gegevens en de motor in (model, bouwjaar, kilometerstand, staat).",
  "inkoop.steps.step2": "Wij waarderen de motor aan de hand van marktgegevens — geen inspectie nodig.",
  "inkoop.steps.step3": "Je ontvangt binnen één werkdag een voorstel per e-mail.",
  "inkoop.steps.step4": "Zodra we het eens zijn, regelen wij ophalen — of je levert de motor zelf bij ons aan.",
  "inkoop.yourLoss": "Jouw huidige motor",
  "inkoop.useCase1": "Net een nieuwe model gekocht?",
  "inkoop.useCase1Desc": "Wij regelen de verkoop van je oude motor — snel, eerlijke prijs, geen rompslomp.",
  "inkoop.useCase2": "Wil je inruilen?",
  "inkoop.useCase2Desc": "Je huidige motor vormt de basis van de aanschafprijs — je betaalt alleen het verschil.",
  "inkoop.useCase3": "Inruil tegen een nieuwer model",
  "inkoop.abuse.title": "Meerdere aanvragen gedetecteerd",
  "inkoop.abuse.body": "Om spam te voorkomen beperken wij aanvragen vanaf dit IP-adres tot één per uur. Vragen over een waardebepaling? Neem contact met ons op via telefoon.",
  "inkoop.form.name": "Name*",
  "inkoop.form.phone": "Telefoonnummer*",
  "inkoop.form.email": "E-mailadres*",
  "inkoop.form.zip": "Postcode (woonplaats)",
  "inkoop.form.include": "Omschrijving toevoegen (optioneel)",
  "inkoop.modalPrice": "Hoeveel is je huidige motor waard?",

  // service / maintenance (app/(public)/onderhoud/page.tsx)
  "onderhoud.title": "Motoronderhoud & reparatie",
  "onderhoud.hero": "Van routineonderhoud tot grootschalig werk — onze eigen werkplaats is uitgerust met merkoriginal onderdelen voor alle Nederlandse en Japanse merken.",
  "onderhoud.note": "Onderdelen of complete motoren kunnen ook worden geleverd — plan dit via telefoon of WhatsApp en wij bevestigen snel een afspraak.",
  "onderhoud.services.title": "Onze diensten",
  "onderhoud.serviceItem": "Diagnostisch werk, onderhoud, reparatie & carrosserie-werk (uitgevoerd met merkoriginal onderdelen en fabrikantsopties waar mogelijk).",
  "onderhoud.actual": "De daadwerkelijke werktijd hangt af van onverwachte omstandigheden zoals schade aan onderdelen; de kosten zijn daarom gebaseerd op onze ervaring en kunnen licht afwijken.",
  "onderhoud.warranty": "Op al het door ons uitgevoerde werk geldt fabrieksgarantie op het eindresultaat, voor zover onderdelen of materialen door ons worden besteld.",
  "onderhoud.reason1": "Pechwerk achteraf is vaak duurder dan nodig — soms kan het helemaal zonder onderhoud.",
  "onderhoud.reason2": "Reparatiewerk kan snel gebeuren: onze werkplaats is vaak bijna leeg — check bij ons of het dringend is.",
  "onderhoud.reason3": "Elke motor die niet veilig rijdt behoeft aandacht — tussen APK's en regulier onderhoud houden wij hem rijdbaar voor jou.",
  "onderhoud.contact.title": "Neem contact op of maak een afspraak",
  "onderhoud.contact.text": "Woon je in de buurt van Enschede? Dan kun je tijdens openingstijden zonder afspraak bij ons langs op bedrijfsadres. Heb je assistance nodig van onze werkplaats? Bel ons tijdens kantooruren of stuur een WhatsAppje en we reageren zo snel mogelijk.",
  "onderhoud.contact.phone": "Bel ons:",
  "onderhoud.contact.whatsapp": "Stuur een WhatsApp-appje:",
  "onderhoud.contact.email": "Of stuur een e-mail:",
  "onderhoud.contact.address": "Address:",
  "onderhoud.contact.openingHours": "Openingstijden:",
  "onderhoud.waConfirm": "Hoi, ik wil graag een afspraak maken voor onderhoudswerk.",

  // contact (app/(public)/contact/page.tsx + actions)
  "contact.title": "Contact",
  "contact.subtitle": "Ben je op zoek naar een motor, heb je technische vragen of wil je langs? Stuur ons een bericht — we reageren snel en betrouwbaar.",
  "contact.phoneLabel": "Phone",
  "contact.whatsappLabel": "WhatsApp",
  "contact.emailLabel": "Email",
  "contact.addressLabel": "Address",
  "contact.form.name": "Name*",
  "contact.form.subject": "Subject*",
  "contact.form.message": "Message*",
  "contact.form.rateLimit": "Wacht een paar minuten voor je nog een bericht verstuurt.",
  "contact.success": "Bedankt voor je bericht! We nemen binnen 1 werkdag contact met je op.",
  "contact.failure": "Dat lukte niet — probeer het opnieuw of stuur ons een e-mail.",
  "contact.whatsappDefault": "Hallo, ik heb een vraag over dit.",

  // inkoop form errors (app/(public)/inkoop/actions.ts)
  "form.nameError": "Vul je naam in",
  "form.phoneError": "Vul je telefoonnummer in",
  "form.emailError": "Vul een geldig e-mailadres in",
  "form.postcodeError": "Postcodes zijn zoals 1234 AB ( Stad )",
  "form.addressError": "Vul een adres in",
  "form.phoneInvalid": "Controleer je telefoonnummer, of neem contact met ons op via e-mail.",
  "form.kentekenInvalid": "Kenteken is niet geldig (formaat AB-123-C).",
  "form.ribOkCodeInvalid": "IBAN niet correct.",
  "form.mailEmailInvalid": "Vul een geldig e-mailadres in.",
  "form.amountMax": "Opgevraagd bedrag (max € 90.000).",
  "form.pictureFormat": "De afbeelding moet JPG, PNG, WEBP of GIF zijn.",
  "form.pictureSize": "De afbeelding mag maximaal 10MB zijn.",

  // news letter (app/(public)/nieuwsbrief/actions.ts)
  "newsletter.emailError": "Vul een geldig e-mailadres in?",
  "newsletter.emailSuccess": "Bedankt voor je aanmelding! Check je inbox voor de bevestiging.",

  // generic client component strings
  "anon.nameDefault": "Naamloze bezoeker",
  "anon.title": "Op zoek naar een motor?",
  "body.deleteConfirm": "Alle gegevens en foto's worden definitief verwijderd. Weet je het zeker?",
  "role.admin": "Beheerder",
  "role.owner": "Eigenaar",
  "role.accountant": "Boekhouder",
  "role.buyer": "Koper",
  "role.seller": "Verkoper",
  "role.mechanic": "Monteur",

  // ---- issue #40 wave additions (from /tmp/i18n-map.jsonl + manual recovery) ----
  "bikes.empty": "Geen motoren gevonden in de voorraad. Checklater snel opnieuw of",
  "bikes.sellIn": "lever ons een motor in",
  "bikes.sort.mileageDesc": "KM \u2193",
  "bikes.sort.new": "Nieuwste",
  "bikes.titleAccent": "koop",
  "bikes.titlePre": "Motoren te",
  "contact.bookHeading": "Boek een afspraak",
  "contact.cardAddress": "Adres",
  "contact.cardEmail": "E-mail",
  "contact.cardPhone": "Telefoon",
  "contact.cardWhatsapp": "WhatsApp",
  "contact.cardWhatsappValue": "Stuur een appje",
  "contact.dateInvalid": "Kies een geldige datum.",
  "contact.intro": "Stuur een appje, bel ons of mail \u2014 we reageren binnen 24 uur. Voor directere WhatsApp:",
  "contact.requiredMissing": "Controleer de verplichte informatie voor deze service.",
  "contact.serviceUnavailable": "Deze service is niet meer beschikbaar.",
  "contact.slotConflict": "Dit tijdstip is niet beschikbaar. Kies een ander moment.",
  "contact.timeInvalid": "Kies een geldige tijd.",
  "contact.titleAccent": "afspraak",
  "contact.titlePre": "Contact &",
  "detail.appointment": "Maak een afspraak om te komen kijken",
  "detail.metaFallback": "Motor te koop \u2014 MotoSchurink",
  "detail.mileage": "Kilometerstand",
  "detail.year": "Bouwjaar",
  "form.errors.address": "Vul een adres in.",
  "form.errors.email": "Vul een geldig e-mailadres in.",
  "form.errors.generic": "Er ging iets mis \u2014 probeer het opnieuw.",
  "form.errors.kenteken": "Kenteken lijkt niet geldig (bijv. AB-12-C).",
  "form.errors.mileage": "Kilometerstand moet een positief getal zijn.",
  "form.errors.name": "Vul een naam in.",
  "form.errors.phone": "Vul een geldig telefoonnummer in.",
  "form.errors.postcode": "Vul een geldige postcode in (bijv. 1234 AB).",
  "home.ctaHero": "Bekijk motoren",
  "home.ctaSell": "Verkoop je motor",
  "home.newsTitle": "Nieuws",
  "home.blocksGallery": "Recent werk",
  "home.blocksTestimonials": "Wat klanten zeggen",
  "home.blocksFaq": "Veelgestelde vragen",
  "home.blocksAbout": "Over de winkel",
  "home.blocksServices": "Uitgelichte diensten",
  "home.blocksImageAlt": "Foto",
  "home.recentAccent": "verkocht",
  "home.recentSub": "/ verkrijgbaar",
  "home.recentTitle": "Recentelijk",
  "home.sellIn": "koop je motor bij ons in",
  "home.services.buy.body": "Betaal direct, wij regelen de papieren en het transport.",
  "home.services.buy.title": "Inkoop",
  "home.services.sale.body": "Landelijke dekking, transparante prijzen, epoxy gecheckt op frames en suites.",
  "home.services.sale.title": "Verkoop",
  "home.services.service.body": "APK-programma's, bandenservice, diagnostic en custom work in onze eigen workshop.",
  "home.services.service.title": "Service",
  "inkoop.metaTitle": "Motor inkoop \u2014 MotoSchurink",
  "inkoop.steps.1": "1 \u00b7 Vul het formulier + foto's in (duurt ~2 minuten)",
  "inkoop.steps.2": "2 \u00b7 Ontvang een waardebepaling \u2014 grotendeels geautomatiseerd, zonder afspraak",
  "inkoop.steps.3": "3 \u00b7 Accepteer het voorstel en lever de motor bij onze workshop af",
  "inkoop.steps.4": "4 \u00b7 Betaling vindt plaats bij oplevering",
  "inkoop.titleAccent": "motor",
  "inkoop.titlePost": "verkopen?",
  "inkoop.titlePre": "Uw",
  "newsletter.alreadyOnList": "Je staat al op de lijst.",
  "over.metadata.title": "Over MotoSchurink \u2014 Dealer & Workshop",
  "over.p1": "MotoSchurink is opgericht uit een pure passie voor motors: elke motor die onze workshop binnenkomt, wordt treated alsof het onze eigen is.OUR customers are family \u2014 and our passion for fair dealing shows in every price we ask.",
  "over.p2": "Rather than cutting corners with generic parts or off-the-shelf tuners, we rebuild standard blocks ourselves in our own workshop. We keep a inventory of part batches \u2014 old belts, cables, housings, tiles and bolts \u2014 to ensure that our customers' safe and safe ride.",
  "over.p3": "Van de eerste APK-check tot complete custom builds: bij ons vind je geen verrassingen onder de motorkap, en dat is onze standaard belofte. Duidelijkheid voorbij alles.",
  "over.titlePre": "Over",
  "privacy.metadata.title": "Privacy — MotoSchurink",
  "privacy.title": "Privacybeleid",
  "privacy.updatedPlaceholder": "placeholder \u2014 vul datum in voor publicatie.",
  "terms.heading": "Algemene Voorwaarden",
  "terms.metadata.title": "Algemene Voorwaarden \u2014 MotoSchurink",
  // Issue #24 §5: category filter chips on the public inventory list (/motoren).
  "bikes.filterAll": "Alles",
};

const EN: Dict = {
  // chrome / navigation
  "nav.home": "Home",
  "nav.bikes": "Motorcycles",
  "nav.buy": "Buy-in",
  "nav.service": "Service",
  "nav.contact": "Contact",
  "nav.mobileCta": "Motorcycles",
  "nav.ariaHome": "{site} — home",

  // language switcher
  "lang.label": "Language",
  "lang.nl": "NL",
  "lang.en": "EN",
  "lang.switchTo": "Switch to {lang}",

  // footer
  "footer.nav": "Navigation",
  "footer.bikes": "Motorcycles for sale",
  "footer.buy": "Buy-in",
  "footer.service": "Maintenance",
  "footer.about": "About {site}",
  "footer.contact": "Contact",
  "footer.hours": "Opening hours",
  "footer.newsletter": "Newsletter",
  "footer.newsletterBlurb": "Receive updates on new motorcycles in stock — no spam, unsubscribe anytime.",
  "footer.privacy": "Privacy policy",
  "footer.terms": "Terms of use",

  // cookie notice
  "cookie.text": "This site uses functional cookies to work (session, inventory, purchase form). No tracking cookies without your permission.",
  "cookie.accept": "Understood",
  "cookie.privacy": "Privacy policy",

  // whatsapp bubble
  "whatsapp.message": "Hello, I have a question about {site}.",
  "whatsapp.label": "Send {site} a WhatsApp message",
  "whatsapp.title": "Chat with us via WhatsApp",
  "whatsapp.button": "Chat on WhatsApp",

  // shared bike parts
  "bike.status.available": "Available",
  "bike.status.reserved": "Reserved",
  "bike.status.sold": "Sold",
  "bike.priceOnRequest": "Price on request",
  "bike.sellQuick": "Sell your motorcycle via Buy-in",
  "bike.askWhatsApp": "Ask about {model} via WhatsApp",
  "bike.specsTitle": "Characteristics",
  "bike.brandYear": "Brand, year",
  "bike.mileages": "Mileage",
  "bike.engine": "Engine capacity",
  "bike.frame": "Frame number",
  "bike.owners": "Number of owners",
  "bike.ptWeight": "Curb weight",
  "bike.partsCount": "Number of parts",
  "bike.consumptionSummary": "Energy consumption",
  "bike.frameId": "Frame number",
  "bike.notAvailableShort": "Undisclosed",
  "bike.noPartsShort": "No parts registered yet",
  "bike.photoPending": "Photo coming soon",

  // homepage
  "home.heroAlt": "Example of a motorcycle for sale at {site}",
  "home.showAllBikes": "Show all motorcycles",
  "home.heroPoint1": "New & used motorcycles",
  "home.heroPoint2": "Buy-in, trade-in and part-exchange",
  "home.heroPoint3": "Fast delivery anywhere in the Netherlands",
  "home.showAllBikesCta": "View all motorcycles ({count})",
  "home.heroBody": "{site} is the specialist for motorcycle sales, trade-in and part-exchange. Whether you are looking for your dream bike or want to trade in your current machine — we arrange it all. Professional valuation, fair prices, no nonsense.",
  "home.contactDefault": "Contact via phone, email or WhatsApp — we respond quickly.",
  "home.recentSales": "Recently sold",
  "home.viewAll": "View all →",
  "home.noSales": "No recently sold motorcycles at the moment.",
  "home.visited": "Recently viewed",
  "home.cars": "Other models",
  "home.delivery": "Anywhere in NL",
  "home.partExplain": "Part-exchange possible — trade in your current bike.",
  "home.explainedDirect": "Direct contact with owner",
  "home.whyMoto": "Why buy at {site}?",
  "home.whyMotoBody": "From part-exchange to financed delivery — everything goes through our own workshop, and every bike is checked front-to-back before sale.",
  "home.noBikes": "No motorcycles available at the moment — check back soon or call us for a purchase inquiry.",
  "home.lastSold": "Last sold",
  "home.news": "Latest news",
  "home.noNews": "No news updates at the moment.",
  "home.services": "Our services",
  "home.serviceBuy": "Buying",
  "home.serviceBuyDesc": "Well-maintained motorcycles from direct sellers, fully checked before sale, with warranty.",
  "home.serviceSell": "Selling & part-exchange",
  "home.serviceSellDesc": "Bought a new motorcycle? We take care of selling your previous bike — fast, fair pricing, no hassle.",
  "home.serviceRepair": "Repair & maintenance",
  "home.serviceRepairDesc": "Professional workshop with our own staff and brand-original parts: diagnostic work, maintenance and repairs.",
  "home.contact": "Get in touch",
  "home.contactBody": "Are you looking for a motorcycle, or do you have a bike you want to trade in? Contact us — we respond quickly and reliably.",
  "home.phoneEmail": "Phone or email:",
  "home.whatsapp": "WhatsApp is the fastest way:",

  // motorcycles listing
  "bikes.title": "Motorcycles for sale",
  "bikes.subtitle": "Browse our stock — every bike is inspected by a mechanic before being listed for sale. Can't find what you're looking for? Feel free to contact us.",
  "bikes.searchModel": "Search model…",
  "bikes.searchNoResults": "No matching models found — adjust your search on the left.",
  "bikes.noBikes": "No motorcycles in the stock right now — check back soon or send us a purchase request and we'll arrange one.",
  "bikes.noBikesBody": "A part-exchange can often be the solution: send us your current bike and we will appraise it, after which you can apply the value towards your new motor.",
  "bikes.arriveSoon": "Incoming stock — a new motorcycle arrives every week; contact us to get on the list.",
  "bikes.prev": "‹ Previous",
  "bikes.next": "Next ›",
  "bikes.sort.newest": "Newest",
  "bikes.sort.priceAsc": "Price ↑",
  "bikes.sort.priceDesc": "Price ↓",
  "bikes.sort.yearAsc": "Year ↑",
  "bikes.sort.yearDesc": "Year ↓",
  "bikes.sort.kmAsc": "Mileage ↑",
  "bikes.sort.kmDesc": "Mileage ↓",

  // motorcycle detail
  "detail.specs": "Characteristics",
  "detail.brandYear": "Brand, year",
  "detail.mileages": "Mileage",
  "detail.engine": "Engine capacity",
  "detail.power": "Power",
  "detail.frame": "Frame number",
  "detail.owners": "Number of owners",
  "detail.ptWeight": "Curb weight",
  "detail.partCount": "Parts registered",
  "detail.consumption": "Energy label",
  "detail.registeredNow": "Registered now — part-exchange possible",
  "detail.confirmPrice": "Confirm request price",
  "detail.askEmail": "Ask a question via email",
  "detail.whatsapp": "WhatsApp us about this motorcycle",
  "detail.scheduleCall": "Schedule an appointment to come take a look",
  "detail.owner": "Seller",
  "detail.ownerNote": "Usually available by phone or email. Prefer WhatsApp? Click the button below and we'll open a chat with our owner directly.",
  "detail.contactOwner": "Contact via WhatsApp",
  "detail.title": "{make} {model} for sale at {site}",
  "detail.notFoundTitle": "Not found",
  "detail.defaultSeoDesc": "Check this motorcycle in our online shop — no costs, directly from the owner.",

  // buy-in form
  "inkoop.title": "Sell your motorcycle to {site}",
  "inkoop.intro": "Fill in your details below — you'll be contacted within 1 business day with a fair quote, without obligation. No commitments, no hidden costs.",
  "inkoop.trust1": "Free vehicle valuation (no obligations)",
  "inkoop.trust2": "Immediate settlement via bank transfer",
  "inkoop.trust3": "No hidden costs — buying and selling is free",
  "inkoop.steps.title": "How it works",
  "inkoop.steps.step1": "Enter your details and the motorcycle (model, year, mileage, condition).",
  "inkoop.steps.step2": "We appraise the vehicle in-house based on market data — no inspection required.",
  "inkoop.steps.step3": "You receive a quote via email within one business day.",
  "inkoop.steps.step4": "Once agreed, we arrange pickup — or you drop it off yourself.",
  "inkoop.yourLoss": "Your current motorcycle",
  "inkoop.useCase1": "Just bought a new model?",
  "inkoop.useCase1Desc": "We take care of the sale of your previous bike — fast, fair pricing, no hassle.",
  "inkoop.useCase2": "Want to trade in?",
  "inkoop.useCase2Desc": "Your current bike forms the basis for the purchase price — you pay only the difference.",
  "inkoop.useCase3": "Part-exchange against a newer model",
  "inkoop.abuse.title": "Frequent requests detected",
  "inkoop.abuse.body": "To prevent spam, we limit requests to this machine from one IP within an hour. Questions about a valuation? Contact us by phone.",
  "inkoop.form.name": "Name*",
  "inkoop.form.phone": "Phone number*",
  "inkoop.form.email": "Email address*",
  "inkoop.form.zip": "Postcode (city)",
  "inkoop.form.include": "Include details (optional)",
  "inkoop.modalPrice": "How much is your current bike worth?",

  // maintenance
  "onderhoud.title": "Motorcycle maintenance & repair",
  "onderhoud.hero": "From routine maintenance to major work — our own workshop is equipped with brand-original parts for all Dutch and Japanese brands.",
  "onderhoud.note": "Part or whole delivery can also be arranged — schedule by phone or WhatsApp and we'll promptly confirm an appointment.",
  "onderhoud.services.title": "Our services",
  "onderhoud.serviceItem": "Diagnostic work, maintenance, repair & bodywork (work carried out by brand-original parts and factory accessories where possible).",
  "onderhoud.actual": "Actual work time depends on unforeseen circumstances such as damage to parts; costs are therefore quoted based on our experience and can deviate slightly.",
  "onderhoud.warranty": "On all work performed, if parts or materials ordered from us, we provide a factory warranty on the finished work.",
  "onderhoud.reason1": "Running repairs with an odometer reading is often cheaper than necessary — sometimes even without maintenance.",
  "onderhoud.reason2": "Repair work can be done quickly: our workshop is often empty — call in and check whether it's urgent?",
  "onderhoud.reason3": "Any motorcycle that does not ride safely needs attention — between MOT and regular maintenance, we keep it roadworthy for you.",
  "onderhoud.contact.title": "Get in touch or make an appointment",
  "onderhoud.contact.text": "Are you located near Enschede? Then you can come by unannounced during opening hours at our company address — no appointment needed. Do you need help from the workshop? Call us on the phone during working hours or send a message via WhatsApp and we'll get back to you as soon as possible.",
  "onderhoud.contact.phone": "Call us:",
  "onderhoud.contact.whatsapp": "Send a WhatsApp message:",
  "onderhoud.contact.email": "Or send an email:",
  "onderhoud.contact.address": "Address:",
  "onderhoud.contact.openingHours": "Opening hours:",
  "onderhoud.waConfirm": "Hi, I'd like to make an appointment for maintenance work.",

  // contact
  "contact.title": "Contact",
  "contact.subtitle": "Are you looking for a motorcycle, do you need technical advice, or do you have a question? Send us a message — we respond quickly and reliably.",
  "contact.phoneLabel": "Phone",
  "contact.whatsappLabel": "WhatsApp",
  "contact.emailLabel": "Email",
  "contact.addressLabel": "Address",
  "contact.form.name": "Name*",
  "contact.form.subject": "Subject*",
  "contact.form.message": "Message*",
  "contact.form.rateLimit": "Please wait a few minutes before sending another message.",
  "contact.success": "Thanks for your message! We'll get back to you within 1 business day.",
  "contact.failure": "That didn't work — please try again or send an email instead.",
  "contact.whatsappDefault": "Hello, I have a question about this.",

  // form errors
  "form.nameError": "Please fill in your name!",
  "form.phoneError": "Please fill in your phone number!",
  "form.emailError": "Please enter a valid email address or phone number!",
  "form.postcodeError": "Postcodes are like 1234 AB (city)",
  "form.addressError": "Please enter an address to complete the form",
  "form.phoneInvalid": "Check phone number or contact us by e-mail.",
  "form.kentekenInvalid": "License plate not valid (e.g. AB-123-C).",
  "form.ribOkCodeInvalid": "IBAN not correct.",
  "form.mailEmailInvalid": "Please enter a valid email address.",
  "form.amountMax": "Requested amount (€ max €90,000).",
  "form.pictureFormat": "The image must be JPG, PNG, WEBP or GIF.",
  "form.pictureSize": "The image size must be less than 10MB.",

  // newsletter
  "newsletter.emailError": "Please enter a valid email address?",
  "newsletter.emailSuccess": "Thanks for signing up! Check your inbox for confirmation.",

  // generic client component strings
  "anon.nameDefault": "Go to name",
  "anon.title": "Looking for a motorcycle?",
  "body.deleteConfirm": "All details and photos will be permanently deleted, are you sure?",
  "role.admin": "Administrator",
  "role.owner": "Owner",
  "role.accountant": "Accountant",
  "role.buyer": "Buyer",
  "role.seller": "Seller",
  "role.mechanic": "Mechanic",

  // ---- issue #40 wave additions (from /tmp/i18n-map.jsonl + manual recovery) ----
  "bikes.empty": "No motorcycles found in stock. Check back soon or",
  "bikes.sellIn": "deliver one to us",
  "bikes.sort.mileageDesc": "Mileage \u2193",
  "bikes.sort.new": "Newest",
  "bikes.titleAccent": "sale",
  "bikes.titlePre": "Motorcycles for",
  "contact.bookHeading": "Book an appointment",
  "contact.cardAddress": "Address",
  "contact.cardEmail": "Email",
  "contact.cardPhone": "Phone",
  "contact.cardWhatsapp": "WhatsApp",
  "contact.cardWhatsappValue": "Send an app",
  "contact.dateInvalid": "Choose a valid date.",
  "contact.intro": "Send an app, call or email \u2014 we reply within 24 hours. For quicker WhatsApp:",
  "contact.requiredMissing": "Check the required information for this service.",
  "contact.serviceUnavailable": "This service is no longer available.",
  "contact.slotConflict": "That time slot is not available. Please pick another moment.",
  "contact.timeInvalid": "Choose a valid time.",
  "contact.titleAccent": "appointment",
  "contact.titlePre": "Contact &",
  "detail.appointment": "Book an appointment to view it",
  "detail.metaFallback": "Motorcycle for sale \u2014 MotoSchurink",
  "detail.mileage": "Mileage",
  "detail.year": "Year",
  "form.errors.address": "Please enter your address.",
  "form.errors.email": "Please enter a valid email address.",
  "form.errors.generic": "Something went wrong \u2014 please try again.",
  "form.errors.kenteken": "License plate doesn't look right (e.g. AB-12-C).",
  "form.errors.mileage": "Mileage must be a positive number.",
  "form.errors.name": "Please enter your name.",
  "form.errors.phone": "Please enter a valid phone number.",
  "form.errors.postcode": "Please enter a valid postcode (e.g. 1234 AB).",
  "home.ctaHero": "View motorcycles",
  "home.ctaSell": "Sell your motorcycle",
  "home.newsTitle": "News",
  "home.blocksGallery": "Recent work",
  "home.blocksTestimonials": "What customers say",
  "home.blocksFaq": "Frequently asked questions",
  "home.blocksAbout": "About the shop",
  "home.blocksServices": "Featured services",
  "home.blocksImageAlt": "Photo",
  "home.recentAccent": "sold",
  "home.recentSub": "/ available",
  "home.recentTitle": "Recently",
  "home.sellIn": "sell your motorcycle to us",
  "home.services.buy.body": "Pay instantly, we arrange the paperwork and transport.",
  "home.services.buy.title": "Trade-in",
  "home.services.sale.body": "Nationwide coverage, transparent prices, epoxy-checked frames and sets.",
  "home.services.sale.title": "Sales",
  "home.services.service.body": "APK inspections, tire service, diagnostics and custom work in our own workshop.",
  "home.services.service.title": "Service",
  "inkoop.metaTitle": "Sell your motorcycle \u2014 MotoSchurink",
  "inkoop.steps.1": "1 \u00b7 Fill in the form + photos (takes ~2 minutes)",
  "inkoop.steps.2": "2 \u00b7 Receive an appraisal \u2014 mostly automated, no appointment needed",
  "inkoop.steps.3": "3 \u00b7 Accept the offer and deliver the motorcycle to our workshop",
  "inkoop.steps.4": "4 \u00b7 Payment is arranged at pickup",
  "inkoop.titleAccent": "motorcycle",
  "inkoop.titlePost": "?",
  "inkoop.titlePre": "Sell your",
  "newsletter.alreadyOnList": "You're already on the list.",
  "over.metadata.title": "About MotoSchurink \u2014 Dealer & Workshop",
  "over.p1": "MotoSchurink was founded out of a pure passion for motorcycles: every motorcycle that enters our workshop is treated as if it were our own. Our customers are family \u2014 and our passion for fair dealing shows in every price we ask.",
  "over.p2": "Rather than cutting corners with generic parts or off-the-shelf tuners, we rebuild standard blocks ourselves in our own workshop. We keep an inventory of part batches \u2014 old belts, cables, housings, tiles and bolts \u2014 to ensure our customers get a safe, reliable ride.",
  "over.p3": "From the first APK inspection to complete custom builds: at our shop you won't find any surprises under the hood, and that is our standard promise. Clarity above all.",
  "over.titlePre": "About",
  "privacy.metadata.title": "Privacy \u2014 MotoSchurink",
  "privacy.title": "Privacy Policy",
  "privacy.updatedPlaceholder": "placeholder \u2014 fill in date before publication.",
  "terms.heading": "General Terms",
  "terms.metadata.title": "General Terms \u2014 MotoSchurink",
  // Issue #24 §5: category filter chips on the public inventory list (/motoren).
  "bikes.filterAll": "All",
};

/** Resolve a key for a locale; falls back to Dutch, then to the key itself. */
export function t(lang: PublicLang, key: string, vars?: Record<string, string>): string {
  const template = (lang === "en" ? EN[key] : undefined) ?? NL[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, name) => vars[name] ?? m);
}
