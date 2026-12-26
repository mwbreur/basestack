import type { Metadata } from "next";
import { listUsers, getAdminLang } from "@/lib/db";
import { requireAreaPage } from "@/lib/auth";
import { ROLES } from "@/lib/permissions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { t } from "@/lib/admin-i18n"; // Issue: page was never migrated in wave-3 — owner saw English UI on /admin/users (2026-12-26)
import { Alert } from "@/components/ui"; // inline banner for failed writes (golden rule b153463)
import { createUserAction, setUserRoleAction, deleteAccountAction } from "./actions";

export const metadata: Metadata = { title: "Gebruikers — admin" };

import { inputCls, cardBoxCls, cardCls, labelCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)

/** Issue #30: staff accounts & roles. Owner-only; every mutation re-checks
 *  permissions server-side (requirePerm) and writes to the audit log. */
export default async function UsersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await requireAreaPage("users");
  const { error } = await searchParams; // failed writes redirect back with ?error= (actions never throw)
  const lang = getAdminLang(session.username);
  const users = listUsers();
  const owned = users.filter((u) => u.role === "owner");
  // Role identifiers stay English in the DB/form values; only the display label is translated.
  const roleLabel = (r: string) => t(lang, `users.role.${r}`);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "nav.users")}</h1>
      <p className="text-sm text-body">
        {t(lang, "users.intro")}
      </p>
      {error && <Alert tone="error">{error}</Alert>}

      {/* Create a user — grid so the submit button stays on the fields' baseline
          at every width (flex-wrap used to drop it onto a stray line). */}
      {/* cardBoxCls, not cardCls: space-y-3 would re-add margin-bottom to each cell
          and lift the fields 12px above the items-end-aligned submit button. */}
      <form action={createUserAction} className={`${cardBoxCls} grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] sm:items-end`}>
        <label className="block min-w-0">
          <span className={labelCls}>{t(lang, "users.labelUsername")}</span>
          <input name="username" required minLength={3} className={inputCls + " mt-1"} placeholder="mechanic.name" />
        </label>
        <label className="block min-w-0">
          <span className={labelCls}>{t(lang, "users.labelPassword")}</span>
          <input name="password" type="password" required minLength={6} className={inputCls + " mt-1"} />
        </label>
        <label className="block min-w-0">
          <span className={labelCls}>{t(lang, "users.labelRole")}</span>
          <select name="role" className={inputCls + " mt-1"}>
            {ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-xl bg-volt-action px-4 py-2 text-sm font-semibold text-ink w-full sm:w-auto whitespace-nowrap">
          {t(lang, "users.add")}
        </button>
      </form>

      {owned.length === 0 && <p className="text-sm text-red-300">{t(lang, "users.noOwner")}</p>}

      {/* Existing accounts */}
      <div className={"overflow-x-auto " + cardCls}>
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-xs text-body">
            <tr>
              <th className="px-4 py-2">{t(lang, "users.colUser")}</th>
              <th className="px-4 py-2">{t(lang, "users.colRole")}</th>
              <th className="px-4 py-2">{t(lang, "users.colAccount")}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.username === session.username;
              const isLastOwner = u.role === "owner" && owned.length <= 1;
              return (
                <tr key={u.username} className="border-t border-edge">
                  <td className="px-4 py-2 font-mono">{u.username}{isSelf && <span className="text-body text-xs"> · {t(lang, "users.you")}</span>}</td>
                  <td className="px-4 py-2">
                    {isLastOwner ? (
                      <span className="text-xs text-body">{t(lang, "users.ownerLast")}</span>
                    ) : (
                      <form action={setUserRoleAction} className="flex items-center gap-2">
                        <input type="hidden" name="username" value={u.username} />
                        <select name="role" defaultValue={u.role} className="bg-panel border border-edge rounded-lg px-2 py-1 text-xs">
                          {ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                        </select>
                        <button className="text-xs underline text-body hover:text-white">{t(lang, "users.save")}</button>
                      </form>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {isLastOwner ? (
                      <span className="text-xs text-body">—</span>
                    ) : (
                      <ConfirmForm action={deleteAccountAction} confirmMsg={t(lang, "users.deleteConfirm").replace("{name}", u.username)} className="inline">
                        <input type="hidden" name="username" value={u.username} />
                        <button className="text-xs text-red-300 hover:text-red-200">{t(lang, "users.delete")}</button>
                      </ConfirmForm>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}