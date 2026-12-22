import { getSetting } from "./db";

/** Launch placeholder copy — shown until the owner edits the terms at /admin/voorwaarden. */
export const DEFAULT_TERMS_TEXT = [
  "1. Onderscheidende diensten\nMotoSchurink verricht onderhoud, reparatie en verkoop van tweedehands motors. Onderhoud geschiedt met onderdelen uit first- and OEM-kanalen; gebruikte onderdelen (Circulair) worden per stuk geinspecteerd en zijn identificeerbaar uitgesloten zoals in artikel 2 lid 5 van de prijslijst is vermeld.",
  "2. Offertes en overeenkomsten\nAlle offertes zijn vrijblijvend, binnen 14 dagen geldig. Prijzen zijn definitief na schriftelijke bevestiging (ook via WhatsApp).",
  "3. Betaling\nBetaling geschiedt contant of via iDEAL bij oplevering. Facturen binnen 14 dagen; bij te late betaling is wettelijke rente plus incassokosten van toepassing (peilbedrag €59,00 per factuur conform Wet Incassovordering).",
  "4. Garancie\nOp nieuwe onderdelen en reparaties geldt fabrieksgarantie; op used parts geen garantie maar wel 14 dagen inleveren waardeer. Bij repairing claims volgt een diagnose bespoke confirmation within working days (5 werkdagen).",
  "5. Afspraken\nAfspraken worden bevestigd via een appje/WhatsApp; bij no-shows van 24u niet verschenen kan de workshop €45 fee in rekening brengen (max één keer per reservering).",
  "6. Claimoverleg\nMocht claims ontstaan: claimen ter beoordeling vooraf via ons contactformulier — inschikking geschiedt naar Nederlands recht.",
].join("\n\n");

/** The current terms text: owner-edited value from the settings table, else the launch placeholder copy. */
export const getTermsText = (): string => {
  const raw = getSetting("terms")?.trim();
  return raw && raw.length > 0 ? raw : DEFAULT_TERMS_TEXT;
};
