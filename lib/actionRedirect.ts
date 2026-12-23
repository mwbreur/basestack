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
export async function actionRedirect(target: string): Promise<never> {
  const h = await headers();
  const routerDispatched = h.get("next-router-state-tree") != null;
  return redirect(routerDispatched ? target : absPath(target));
}
