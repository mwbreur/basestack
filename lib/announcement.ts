import { getSetting } from "@/lib/db";

/**
 * Issue #38 slice B — admin-managed announcement strip.
 * Single source of truth for reading + sanitising the owner's announcement
 * settings (keys: announcement_enabled / announcement_text / announcement_dest,
 * managed at /admin/settings via saveAnnouncementAction). Both the settings
 * action and the public component go through here so validation can never drift.
 */

export interface AnnouncementState {
  enabled: boolean;
  text: string;
  /** Validated destination, or null when empty/invalid → strip renders without a link. */
  href: string | null;
}

/**
 * Only http(s) absolute URLs and relative paths ("/…") are accepted as an
 * announcement destination; anything else (javascript:, data:, vbscript:, bare
 * words, protocol-relative "//host", control characters) is rejected → no link.
 * Empty input = no link, per the settings form convention.
 */
export function safeAnnouncementHref(raw: string): string | null {
  const dest = raw.trim();
  if (!dest) return null;
  if (/[\u0000-\u001f]/.test(dest)) return null; // control characters → invalid
  if (/^(javascript|data|vbscript|file|blob):/i.test(dest)) return null;
  if (/^https?:\/\//i.test(dest)) {
    try {
      const u = new URL(dest);
      return u.protocol === "http:" || u.protocol === "https:" ? dest : null;
    } catch {
      return null; // malformed absolute URL
    }
  }
  if (dest.startsWith("/") && !dest.startsWith("//") && !/[\s\\]/.test(dest)) return dest;
  return null; // bare words, mailto:, javascript: tricks, etc. → no link
}

/** Reads the announcement settings live (called per-request from the force-dynamic public layout). */
export function announcementState(): AnnouncementState {
  const enabled = getSetting("announcement_enabled") === "true";
  const text = (getSetting("announcement_text") ?? "").trim();
  const href = safeAnnouncementHref(getSetting("announcement_dest") ?? "");
  return { enabled, text, href };
}
