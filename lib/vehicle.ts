export type Reg = {
  owner: "company" | "customer" | "unknown";
  purpose: "stock" | "workshop" | "personal" | "parts";
  customer_id: number | null;
  imported: number;
  foreign_plate: string;
  country: string;
  notes: string;
  revision: number;
  archived: number;
};
export const initial: Reg = {
  owner: "company",
  purpose: "stock",
  customer_id: null,
  imported: 0,
  foreign_plate: "",
  country: "",
  notes: "",
  revision: 0,
  archived: 0,
};
export const compact = (v: string) =>
  v
    .trim()
    .toUpperCase()
    .replace(/[-.\s]/g, "");
export function plate(v: string) {
  const key = compact(v);
  const groups = key.match(/[A-Z]+|[0-9]+/g) ?? [];
  if (key.length !== 6 || groups.join("") !== key) return key;
  return groups
    .flatMap((g) => (g.length === 4 ? [g.slice(0, 2), g.slice(2)] : g))
    .join("-");
}
export function stageLabel(lang: string, name: string) {
  const labels: Record<string, string> = {
    Aangemeld: "Registered",
    Diagnose: "Diagnosis",
    "Wacht op goedkeuring": "Waiting for approval",
    "Wacht op onderdelen": "Waiting for parts",
    "In behandeling": "In progress",
    Gereed: "Ready",
    Afgehaald: "Collected",
    Geannuleerd: "Cancelled",
  };
  return lang === "en" ? (labels[name] ?? name) : name;
}
export const terms = {
  company: ["Motoschurink", "Motoschurink"],
  customer: ["Klant", "Customer"],
  unknown: ["Onbekend", "Unknown"],
  stock: ["Voorraad", "Stock"],
  workshop: ["Werkplaats", "Workshop"],
  personal: ["Eigen gebruik", "Own use"],
  parts: ["Demontage", "Dismantling"],
  owner: ["Eigendom", "Ownership"],
  purpose: ["Bestemming", "Destination"],
  imported: ["Importmotor", "Imported motorcycle"],
  country: ["Land van herkomst", "Country of origin"],
  foreign: ["Buitenlands kenteken", "Foreign registration"],
  publish: ["Publiceren op website", "Publish on website"],
  notes: ["Interne notities", "Internal notes"],
  invalidIdentifier: ["Controleer het opgegeven kenteken of VIN. Beide mogen leeg blijven bij demontage.", "Check the registration or VIN. Both can be left blank for dismantling."],
  invalid: [
    "Vul een kenteken in of kies Importmotor en vul een VIN in.",
    "Enter a registration number or select import and enter a VIN.",
  ],
  bad: [
    "Controleer eigendom en klant. Vernieuw de pagina als het voertuig is gewijzigd.",
    "Check ownership and customer. Reload if the motorcycle changed.",
  ],
  duplicate: [
    "Dit kenteken of VIN bestaat al.",
    "This registration or VIN already exists.",
  ],
  open: ["Motorfiets openen", "Open motorcycle"],
  archive: ["Archiveren", "Archive"],
  restore: ["Herstellen", "Restore"],
  all: ["Alle motoren", "All motorcycles"],
  search: [
    "Zoek op kenteken, VIN, klant, merk of model",
    "Search by plate, VIN, customer, make or model",
  ],
  new: ["Motor toevoegen", "Add motorcycle"],
  empty: ["Geen motoren gevonden.", "No motorcycles found."],
  bikes: ["Motoren", "Motorcycles"],
  profile: ["Overzicht", "Overview"],
  history: ["Historie", "History"],
  maintenance: ["Onderhoud", "Maintenance"],
  photos: ["Foto’s", "Photos"],
  job: ["Werkorder", "Work order"],
  jobs: ["Werkorders", "Work orders"],
  internal: ["Interne werkorder", "Internal work order"],
  external: ["Klantwerkorder", "Customer work order"],
  intake: ["Inname", "Intake"],
  fuel: ["Brandstofniveau", "Fuel level"],
  keys: ["Aantal sleutels", "Number of keys"],
  damage: ["Bestaande schade", "Existing damage"],
  remarks: ["Opmerkingen klant", "Customer comments"],
  pictures: ["Innamefoto’s", "Intake photos"],
  mileage: ["Tellerstand", "Odometer"],
  status: ["Status", "Status"],
  choose: ["Klant kiezen", "Choose customer"],
  linked: ["Gekoppeld aan", "Linked to"],
  error: [
    "Controleer de gegevens en probeer opnieuw. Vernieuw bij wijzigingen.",
    "Check the details and retry. Refresh if the record has changed.",
  ],
  photoHint: [
    "Werkplaatsfoto’s blijven privé.",
    "Workshop photos stay private.",
  ],
  save: ["Opslaan", "Save"],
  invoices: ["Facturen", "Invoices"],
  old: ["Vorige eigenaar", "Previous owner"],
};
export const tr = (lang: string) => (key: keyof typeof terms) =>
  terms[key][lang === "en" ? 1 : 0];
