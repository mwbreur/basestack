/**
 * Issue #30: staff roles + granular permissions (deny-by-default).
 *
 * One source of truth for what each role may do. Enforcement lives in
 * lib/auth.ts (requirePerm / requireAreaPage) and is consulted by every
 * server action; the UI only ever hides things, never decides security.
 *
 * Areas map 1:1 onto the permission matrix from the issue:
 *   customers   — CRM records, enquiries, notes, inkoop (trade-in) inbox
 *   vehicles    — bikes + category taxonomy
 *   inventory   — parts catalog, service packages, stock-affecting edits
 *   appointments— scheduling
 *   jobs        — workshop work orders (labor/parts lines, job status)
 *   invoices    — issue/save/delete invoices
 *   settings    — site content, contact info, branding, opening hours, news, terms
 *   users       — staff accounts and role assignment (owner only)
 */

export type Role = "owner" | "admin" | "mechanic" | "sales";
export type Area =
  | "customers" | "vehicles" | "inventory" | "appointments"
  | "jobs" | "invoices" | "settings" | "users";

const ALL_AREAS: Area[] = ["customers", "vehicles", "inventory", "appointments", "jobs", "invoices", "settings", "users"];

/** role → areas it may touch. "*" grants everything. Anything missing = denied. */
const MATRIX: Record<Role, Area[] | "*"> = {
  owner: "*",
  // administrators run the workshop but staff accounts stay with the owner
  admin: ALL_AREAS.filter((a) => a !== "users"),
  mechanic: ["vehicles", "inventory", "jobs", "appointments"],
  sales: ["customers", "appointments", "invoices", "vehicles"],
};

/** Deny-by-default permission check. Unknown or missing role ⇒ no access. */
export function hasPerm(role: string | null | undefined, area: Area): boolean {
  if (!role) return false;
  const grant = MATRIX[role as Role];
  if (!grant) return false;
  return grant === "*" || grant.includes(area);
}

/** True when the role may open pages/reads in this area (same matrix, one helper for UI). */
export function canAccess(role: string | null | undefined, area: Area): boolean {
  return hasPerm(role, area);
}

export const AREAS = ALL_AREAS;
export const ROLES: Role[] = ["owner", "admin", "mechanic", "sales"];
