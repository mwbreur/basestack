import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getUser, getAdminLang } from "@/lib/db";
import { hasPerm, type Area } from "@/lib/permissions";
import { t } from "@/lib/admin-i18n";
import { setAdminLangAction } from "./shell-actions";
import BrandLogo from "@/components/BrandLogo";
import AdminLangSelect from "@/components/AdminLangSelect";
import AdminNavLink from "@/components/AdminNavLink"; // Issue #24 §2: active-state admin nav links

import { SaveToast } from "@/components/SaveToast"; // owner request 2026-12-26: "saved" popup after every admin write
import { PersistDisclosure } from "@/components/PersistDisclosure"; // owner request 2026-12-26: panels stay open after saves
import KeepScrollOnSave from "@/components/KeepScrollOnSave"; // owner report 2026-12-28: saves must not jump the page back to the top
import { absPath } from "@/lib/absPath";
import { logoutAction } from "@/app/admin/(auth)/login/actions";
// Owner report 2026-12-28: publishing a LIGHT storefront theme (gouda/minimal) repainted the whole
// admin white-on-white because the root layout puts the palette vars on <body>. The admin is product
// UI, not storefront — pin the shipped dark palette here so it never follows the public theme.
import { adminPaletteReset } from "@/lib/storefront-themes";
import type { CSSProperties } from "react";

/** Protected admin shell: every page under this layout requires a valid session.
 *  Sidebar entries are grouped by function; `labelKey: null` renders no header
 *  (used for the top Overview group, which sits directly under the logo). */
type NavItem = [string, string, Area | null];
const NAV_GROUPS: { labelKey: string | null; items: NavItem[] }[] = [
  { labelKey: null, items: [["/admin", "nav.dashboard", null]] },
  { labelKey: "navgroup.voorraad", items: [["/admin/bikes", "nav.bikes", "vehicles"], ["/admin/categories", "nav.categories", "vehicles"], ["/admin/parts", "nav.parts", "inventory"], ["/admin/inkoop", "nav.inkoop", "customers"]] },
  { labelKey: "navgroup.klanten", items: [["/admin/crm", "nav.crm", "customers"], ["/admin/afspraken", "nav.appointments", "appointments"], ["/admin/invoices", "nav.invoices", "invoices"]] }, // Issue #109: dedicated invoice page for the 'invoices' area
  { labelKey: "navgroup.workshop", items: [["/admin/service", "nav.service", "jobs"], ["/admin/workshop", "nav.workshopBikes", "vehicles"], ["/admin/customers", "nav.customers", "customers"], ["/admin/templates", "nav.templates", "settings"], ["/admin/statuses", "nav.statuses", "settings"], ["/admin/job-fields", "nav.jobFields", "settings"]] },
  { labelKey: "navgroup.website", items: [["/admin/nieuws", "nav.nieuws", "settings"], ["/admin/nieuwsbrief", "nav.nieuwsbrief", "settings"], ["/admin/blokken", "nav.blokken", "settings"], ["/admin/voorwaarden", "nav.voorwaarden", "settings"], ["/admin/uren", "nav.uren", "settings"], ["/admin/settings", "nav.settings", "settings"]] },
  { labelKey: "navgroup.beheer", items: [["/admin/users", "nav.users", "users"]] },
];

// Issue #24 §2: less-used sections collapse into a "Meer" dropdown on the mobile pill bar.
const MEER = ["/admin/nieuws", "/admin/nieuwsbrief", "/admin/voorwaarden", "/admin/users"];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  // absPath: Next does not prepend basePath to server-component redirects, so a
  // sub-path deployment (BASE_PATH=/yoursite) still lands on the right URL even
  // when middleware is bypassed or disabled (issue #3 defense-in-depth).
  if (!user) redirect(absPath("/admin/login"));
  // Issue #30: the sidebar reflects the LIVE role (never the possibly-stale JWT
  // claim) and hides areas this role may not touch. Hiding is UX only — every
  // action re-checks permissions server-side via requirePerm/requireAreaPage.
  const liveRole = getUser(user.username)?.role ?? "guest";
  const visible = ([, , area]: NavItem) => area === null || hasPerm(liveRole, area);
  // Flat list drives the mobile pill bar; the desktop sidebar renders per-group and hides empty groups.
  const nav = NAV_GROUPS.flatMap((g) => g.items).filter(visible);
  // Issue #41: per-account UI language — read live so a change shows on the next request.
  const liveLang = getAdminLang(user.username);

  return (
    <div className="h-screen flex overflow-hidden" style={adminPaletteReset() as CSSProperties}>
      <SaveToast label={t(liveLang, "shell.saved")} />
      <PersistDisclosure />
      <KeepScrollOnSave />
      {/* Sidebar */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-edge bg-ink/95 p-4 gap-1">
        <BrandLogo className="font-display font-black text-lg mb-4 px-2" />
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1">{NAV_GROUPS.map((g) => {
          const items = g.items.filter(visible);
          if (!items.length) return null;
          return (
            <div key={g.labelKey ?? "overview"} className="flex flex-col gap-1">
              {g.labelKey && <div className="px-3 pt-3 text-[10px] font-semibold uppercase tracking-widest text-body/60">{t(liveLang, g.labelKey)}</div>}
              {items.map(([href, key]) => (
                <AdminNavLink key={href} href={href} className="px-3 py-2 rounded-lg text-sm text-body hover:bg-panel hover:text-white transition-colors">{t(liveLang, key)}</AdminNavLink>
              ))}
            </div>
          );
        })}</div>
        <div className="mt-auto pt-4 border-t border-edge">
          <div className="px-3 pb-2 text-xs text-body truncate">{user.username} · {liveRole}</div>
          {/* Issue #41: language picker — client component so the auto-submit select's onChange stays inside a client boundary. */}
          <AdminLangSelect value={liveLang} action={setAdminLangAction} />
          <form action={logoutAction}>
            <button type="submit" className="w-full px-3 py-2 rounded-lg text-sm text-left text-red-300 hover:bg-red-500/10 transition-colors">{t(liveLang, "shell.logout")}</button>
          </form>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Mobile top bar */}
        <header className="md:hidden sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-ink/95 border-b border-edge">
          <BrandLogo className="font-display font-black" />
          <form action={logoutAction}>
            <button type="submit" className="text-sm text-red-300 px-3 py-1.5 rounded-lg border border-edge">{t(liveLang, "shell.logout")}</button>
          </form>
        </header>
        {/* mobile nav pills — Issue #24 §2: direct shortcuts for frequent areas, "Meer" for the rest */}
        <nav className="md:hidden flex gap-1 overflow-x-auto px-2 py-2 border-b border-edge text-sm">
          {nav.filter(([href]) => !MEER.includes(href)).map(([href, key]) => (
            <AdminNavLink key={href} href={href} className="px-3 py-1.5 rounded-full border border-edge text-body whitespace-nowrap">{t(liveLang, key)}</AdminNavLink>
          ))}
          <details className="shrink-0 relative">
            <summary className="px-3 py-1.5 rounded-full border border-edge text-body whitespace-nowrap cursor-pointer list-none">{t(liveLang, "shell.more")}</summary>
            <div className="absolute right-0 top-full z-20 mt-1 flex min-w-44 flex-col gap-1 rounded-xl border border-edge bg-panel p-2 shadow-xl">
              {nav.filter(([href]) => MEER.includes(href)).map(([href, key]) => (
                <AdminNavLink key={href} href={href} className="px-3 py-1.5 rounded-full border border-edge text-body whitespace-nowrap">{t(liveLang, key)}</AdminNavLink>
              ))}
            </div>
          </details>
        </nav>
        {/* Wide column: uses the full screen up to 1440p width (2560px), then caps and stays centered.
            The scroll container IS the content column, so the scrollbar sits next to it, not in a far gutter. */}
        <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 max-w-[2560px] mx-auto w-full">{children}</main>
      </div>
    </div>
  );
}