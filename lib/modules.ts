import { getSetting } from "./db";

/**
 * Issue #23 §1: admin-managed module toggles (settings page → "Modules" card).
 *
 * Contract for components that should hide themselves when a module is off:
 *   import { isModuleDisabled } from "@/lib/modules";
 *   if (isModuleDisabled("inkoop")) return null;
 *
 * The setting is a comma-separated list of disabled module names; empty or unset
 * means every module is enabled. Like lib/format.ts and lib/site.ts, the value is
 * resolved per call (no module-load snapshot) so toggling in the admin applies
 * immediately without a restart.
 */

/** The modules an owner can switch off, in settings-UI order. */
export const MODULES = ["inkoop", "nieuws", "blocks", "announcement"] as const;

export type ModuleName = (typeof MODULES)[number];

/** True when the given module is listed in the `modules_disabled` setting. */
export function isModuleDisabled(mod: string): boolean {
  return (getSetting("modules_disabled") ?? "")
    .split(",")
    .map((s) => s.trim())
    .includes(mod);
}
