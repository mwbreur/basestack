import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, requireAdmin } from "@/lib/auth";
import { absPath } from "@/lib/absPath";
import { logoutAction } from "@/app/admin/(auth)/login/actions";

/** Protected admin shell: every page under this layout requires a valid session. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  // absPath: Next does not prepend basePath to server-component redirects, so a
  // sub-path deployment (BASE_PATH=/yoursite) still lands on the right URL even
  // when middleware is bypassed or disabled (issue #3 defense-in-depth).
  if (!user) redirect(absPath("/admin/login"));

  return (
    <div className="h-screen flex overflow-hidden">
      {/* Sidebar */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-edge bg-ink/95 p-4 gap-1">
        <div className="font-display font-black text-lg mb-4 px-2">Moto<span className="text-volt">Schurink</span></div>
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1">{[
          ["/admin", "Dashboard"],
          ["/admin/bikes", "Motoren"],
          ["/admin/categories", "Categorieën"],
          ["/admin/inkoop", "Inkoop inbox"],
          ["/admin/afspraken", "Afspraken"],
          ["/admin/crm", "CRM"],
          ["/admin/service", "Service"],
          ["/admin/nieuws", "Nieuws"],
          ["/admin/voorwaarden", "Voorwaarden"],
          ["/admin/uren", "Openingstijden"],
          ["/admin/settings", "Website instellingen"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="px-3 py-2 rounded-lg text-sm text-body hover:bg-panel hover:text-white transition-colors">{label}</Link>
        ))}</div>
        <div className="mt-auto pt-4 border-t border-edge">
          <div className="px-3 pb-2 text-xs text-body truncate">{user.username} · {user.role}</div>
          <form action={logoutAction}>
            <button type="submit" className="w-full px-3 py-2 rounded-lg text-sm text-left text-red-300 hover:bg-red-500/10 transition-colors">Uitloggen</button>
          </form>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Mobile top bar */}
        <header className="md:hidden sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-ink/95 border-b border-edge">
          <div className="font-display font-black">Moto<span className="text-volt">Schurink</span></div>
          <form action={logoutAction}>
            <button type="submit" className="text-sm text-red-300 px-3 py-1.5 rounded-lg border border-edge">Uitloggen</button>
          </form>
        </header>
        {/* mobile nav pills */}
        <nav className="md:hidden flex gap-1 overflow-x-auto px-2 py-2 border-b border-edge text-sm">
          {          [["/admin", "Home"], ["/admin/bikes", "Motoren"],
          ["/admin/categories", "Categorieën"], ["/admin/inkoop", "Inkoop"], ["/admin/afspraken", "Afspraken"], ["/admin/crm", "CRM"], ["/admin/service", "Service"], ["/admin/nieuws", "Nieuws"], ["/admin/voorwaarden", "Voorwaarden"], ["/admin/uren", "Uren"], ["/admin/settings", "Website"]].map(([href, label]) => (
            <Link key={href} href={href} className="px-3 py-1.5 rounded-full border border-edge text-body whitespace-nowrap">{label}</Link>
          ))}
        </nav>
        <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 max-w-5xl mx-auto w-full">{children}</main>
      </div>
    </div>
  );
}