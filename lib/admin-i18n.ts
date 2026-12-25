/**
 * Issue #41: per-administrator back-office language.
 *
 * The public site stays Dutch-first (issue #40/#42 own its content pipeline);
 * this module is ONLY the private admin shell. Every string the layout renders
 * resolves through t() with a Dutch fallback — an unknown or missing value can
 * never blank the UI, and two admins may run different languages at once.
 */

export const ADMIN_LANGS = ["nl", "en"] as const;
export type AdminLang = (typeof ADMIN_LANGS)[number];

/** Persisted per-user preference. Invalid values fall back to Dutch. */
export function normalizeAdminLang(value: unknown): AdminLang {
  return value === "en" ? "en" : "nl";
}

type Dict = Record<string, string>;

const NL: Dict = {
  "nav.dashboard": "Dashboard",
  "nav.bikes": "Motoren",
  "nav.categories": "Categorieën",
  "nav.inkoop": "Inkoop inbox",
  "nav.appointments": "Afspraken",
  "nav.crm": "CRM",
  "nav.service": "Service",
  "nav.templates": "Jobtemplates",
  "nav.statuses": "Statussen",
  "nav.jobFields": "Jobvelden",
  "nav.nieuws": "Nieuws",
  "nav.blokken": "Homepage blokken",
  "nav.voorwaarden": "Voorwaarden",
  "nav.uren": "Openingstijden",
  "nav.settings": "Website instellingen",
  "nav.users": "Gebruikers",
  "navgroup.voorraad": "Voorraad",
  "navgroup.klanten": "Klanten & planning",
  "navgroup.workshop": "Workshop",
  "navgroup.website": "Website",
  "navgroup.beheer": "Beheer",
  "shell.language": "Taal",
  "shell.logout": "Uitloggen",
  "shell.more": "Meer",
};

const EN: Dict = {
  "nav.dashboard": "Dashboard",
  "nav.bikes": "Bikes",
  "nav.categories": "Categories",
  "nav.inkoop": "Purchase inbox",
  "nav.appointments": "Appointments",
  "nav.crm": "CRM",
  "nav.service": "Service",
  "nav.templates": "Job templates",
  "nav.statuses": "Statuses",
  "nav.jobFields": "Job fields",
  "nav.nieuws": "News",
  "nav.blokken": "Homepage blocks",
  "nav.voorwaarden": "Terms",
  "nav.uren": "Opening hours",
  "nav.settings": "Website settings",
  "nav.users": "Users",
  "navgroup.voorraad": "Inventory",
  "navgroup.klanten": "Customers & planning",
  "navgroup.workshop": "Workshop",
  "navgroup.website": "Website",
  "navgroup.beheer": "Administration",
  "shell.language": "Language",
  "shell.logout": "Log out",
  "shell.more": "More",
};

const DICTS: Record<AdminLang, Dict> = { nl: NL, en: EN };

/** Translate one admin-shell key; unknown keys or languages degrade to Dutch. */
export function t(lang: unknown, key: string): string {
  const normalized = normalizeAdminLang(lang);
  return DICTS[normalized][key] ?? NL[key] ?? key;
}
