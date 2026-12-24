import type { Metadata } from "next";
import { listUsers } from "@/lib/db";
import { requireAreaPage } from "@/lib/auth";
import { ROLES } from "@/lib/permissions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { createUserAction, setUserRoleAction, deleteAccountAction } from "./actions";

export const metadata: Metadata = { title: "Gebruikers — admin" };

const inputCls = "w-full rounded-xl bg-panel border border-edge px-3 py-2 text-white placeholder:text-body/50 focus:border-volt outline-none";
const cardCls = "rounded-2xl border border-edge bg-card p-4 space-y-3";
const labelCls = "text-xs text-body";

/** Issue #30: staff accounts & roles. Owner-only; every mutation re-checks
 *  permissions server-side (requirePerm) and writes to the audit log. */
export default async function UsersPage() {
  const session = await requireAreaPage("users");
  const users = listUsers();
  const owned = users.filter((u) => u.role === "owner");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="font-display text-2xl font-bold">Gebruikers</h1>
      <p className="text-sm text-body">
        Staff accounts and roles. Changes apply immediately — a role change takes effect on the next request
        (sessions never carry stale privileges) and deletions require the target not to be the last owner.
  </p>

      {/* Create a user */}
      <form action={createUserAction} className={`${cardCls} flex flex-wrap items-end gap-3`}>
        <div className="flex-1 min-w-40">
          <label className={labelCls}>Username</label>
          <input name="username" required minLength={3} className={inputCls} placeholder="mechanic.name" />
        </div>
        <div className="flex-1 min-w-40">
          <label className={labelCls}>Initial password</label>
          <input name="password" type="password" required minLength={6} className={inputCls} />
        </div>
        <div className="flex-1 min-w-40">
          <label className={labelCls}>Role</label>
          <select name="role" className={inputCls}>
            {ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <button className="rounded-xl bg-volt px-4 py-2 text-sm font-semibold text-ink">Add account</button>
      </form>

      {owned.length === 0 && <p className="text-sm text-red-300">Missing owner — run npm run seed (or set OWNER_USERNAME/PASSWORD env before first start).</p>}

      {/* Existing accounts */}
      <div className="rounded-2xl border border-edge overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-xs text-body">
            <tr>
              <th className="px-4 py-2">User</th>
              <th className="px-4 py-2">Role</th>
              <th className="px-4 py-2">Account</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.username === session.username;
              const isLastOwner = u.role === "owner" && owned.length <= 1;
              return (
                <tr key={u.username} className="border-t border-edge">
                  <td className="px-4 py-2 font-mono">{u.username}{isSelf && <span className="text-body text-xs"> · you</span>}</td>
                  <td className="px-4 py-2">
                    {isLastOwner ? (
                      <span className="text-xs text-body">owner (last)</span>
                    ) : (
                      <form action={setUserRoleAction} className="flex items-center gap-2">
                        <input type="hidden" name="username" value={u.username} />
                        <select name="role" defaultValue={u.role} className="bg-panel border border-edge rounded-lg px-2 py-1 text-xs">
                          {ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                        <button className="text-xs underline text-body hover:text-white">Save</button>
                      </form>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {isLastOwner ? (
                      <span className="text-xs text-body">—</span>
                    ) : (
                      <ConfirmForm action={deleteAccountAction} confirmMsg={`Delete account ${u.username}? This cannot be undone.`} className="inline">
                        <input type="hidden" name="username" value={u.username} />
                        <button className="text-xs text-red-300 hover:text-red-200">Delete</button>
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
