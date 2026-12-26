import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { absPath } from "./absPath";

/**
 * Redirect target for server actions, correct in BOTH dispatch modes Next 15 uses:
 *
 * - JS-enabled browser: React dispatches the action through the client router
 *   (recognizable by the `next-router-state-tree` header). The resulting navigation
 *   is treated as app-relative and basePath is applied on top → pass the bare path.
 * - No-JS browser / plain POST (progressive enhancement): Next answers with a 303
 *   whose Location is used verbatim → we must pre-pend basePath ourselves.
 *
 * Without this split, JS-enabled browsers get a DOUBLE basePath
 * (/unsloth/x/unsloth/x/admin…) → 404 after every form submit, while no-JS stays fine.
 */
/** Append ?saved=1 (before any #hash) so the admin shell's SaveToast can confirm the write. */
function withSavedFlag(target: string): string {
  const hashAt = target.indexOf("#");
  const base = hashAt >= 0 ? target.slice(0, hashAt) : target;
  const hash = hashAt >= 0 ? target.slice(hashAt) : "";
  return `${base}${base.includes("?") ? "&" : "?"}saved=1${hash}`;
}

export async function actionRedirect(target: string): Promise<never> {
  const h = await headers();
  // Server-action form dispatch (React-intercepted <form action={…}>) sends `Next-Action`;
  // RSC link navigations send `next-router-state-tree`. Some Next versions drop the latter on
  // action POSTs — sniffing only it made JS-enabled logins land on a DOUBLE basePath again
  // (proved live 2026-12-26: /unsloth/x/unsloth/x/admin → 404/307). Either header present ⇒
  // the client router handles the redirect and re-applies basePath, so pass the bare path.
  const routerDispatched = h.get("next-router-state-tree") != null || h.get("next-action") != null;
  // Admin writes all land back inside the admin shell, which renders SaveToast on ?saved=1.
  // Public-form redirects (contact/inkoop thank-you pages) stay untouched — customers get no flag.
  // error= targets are FAILED writes (owner report 2026-12-26: /admin/job-fields) — a failure must
  // never carry the saved=1 confirmation toast. Successful admin writes keep getting flagged.
  const flagged = target.startsWith("/admin") && !target.includes("saved=") && !target.includes("error=") ? withSavedFlag(target) : target;
  return redirect(routerDispatched ? flagged : absPath(flagged));
}
