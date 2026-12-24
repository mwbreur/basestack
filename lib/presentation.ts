import { getSetting } from "./db";
import { safeAnnouncementHref } from "./announcement";

/** Issue #36: owner-curated header + hero presentation. Every setting has a default that
 * reproduces the current appearance exactly, so installs without any of these keys (legacy or
 * fresh) are unchanged until the owner picks something — no migration, no surprise restyle. */

export type HeaderStyle = "solid" | "transparent" | "glass";
export type HeroOverlay = "none" | "subtle" | "strong";

/** Appearance classes per style (no positioning — stickiness is composed separately below). */
const STYLE_CLASSES: Record<HeaderStyle, string> = {
  solid: "bg-ink/90 backdrop-blur border-b border-edge",
  transparent: "bg-transparent", // no blur/border — the hero scrim keeps contrast (guard below)
  glass: "bg-ink/50 backdrop-blur-xl border-b border-edge/60",
};

export interface Presentation {
  /** Classes for the public <header> element. */
  headerClass: string;
  sticky: boolean;
  /** When set, TopNav swaps to these classes after the owner-defined scroll threshold (client effect). */
  scrollSolidClass?: string;
  heroOverlayClass: string; // gradient utility classes, "" = no gradient div rendered
  heroTitle: string;        // "" = don't render a title (current behavior)
  heroSubtitle: string;
  cta1: { label: string; href: string }; // empty label = use the i18n default at render time
  cta2: { label: string; href: string };
}

function readOneOf<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = String(getSetting(key) ?? "").trim();
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Resolve an owner-provided link or fall back to the safe default. javascript:/data: and
 * anything else safeAnnouncementHref rejects never reaches the anchor href. */
function resolveHref(raw: string, fallback: string): string {
  const v = String(raw ?? "").trim();
  if (!v) return fallback;
  const hit = safeAnnouncementHref(v);
  return hit == null ? fallback : hit; // loose equal: the helper may return null or undefined
}

/** Raw resolved flags (style/stickiness/overlay/scroll-solid) — the admin settings form renders
 * these as checked/radio state so it always mirrors what the public site will do. */
export function presentationFlags(): { style: HeaderStyle; sticky: boolean; overlay: HeroOverlay; scrollSolid: boolean } {
  const style = readOneOf<HeaderStyle>("header_style", ["solid", "transparent", "glass"], "solid");
  let overlay = readOneOf<HeroOverlay>("hero_overlay", ["none", "subtle", "strong"], "strong");
  if (style === "transparent" && overlay === "none") overlay = "subtle"; // same clamp as presentation()
  const sticky = String(getSetting("header_sticky") ?? "on").trim() !== "off";
  const scrollSolid = style !== "solid" && String(getSetting("header_scroll_solid") ?? "on").trim() === "on";
  return { style, sticky, overlay, scrollSolid };
}

/** The resolved presentation for the public chrome + homepage hero. Call per request —
 * the public layout is force-dynamic, so owner edits show on the next reload. */
export function presentation(): Presentation {
  const style = readOneOf<HeaderStyle>("header_style", ["solid", "transparent", "glass"], "solid");
  const overlay = readOneOf<HeroOverlay>("hero_overlay", ["none", "subtle", "strong"], "strong");

  // Contrast guard: a transparent header without any scrim risks unreadable nav text over the
  // hero image — clamp to at least a subtle overlay so the two choices can't combine into that.
  let effOverlay = overlay;
  if (style === "transparent" && effOverlay === "none") effOverlay = "subtle";

  const sticky = String(getSetting("header_sticky") ?? "on").trim() !== "off";

  // Scroll-to-solid is only meaningful while the header starts transparent; default on for those
  // styles (the transition is the point) with an admin kill-switch, and forced off for solid.
  const scrollSolidEnabled = style !== "solid" && String(getSetting("header_scroll_solid") ?? "on").trim() === "on";

  const heroOverlayClass =
    effOverlay === "strong" ? "via-ink/70 to-ink" :
    effOverlay === "subtle" ? "via-ink/50 to-ink/85" :
    "";

  const title = String(getSetting("hero_title") ?? "").trim().slice(0, 140);
  const subtitle = String(getSetting("hero_subtitle") ?? "").trim().slice(0, 220);

  // CTA overrides: empty label falls back to the i18n default at render time; destination is
  // validated here so a bad scheme can never land in an href.
  const cta1 = {
    label: String(getSetting("hero_cta1_label") ?? "").trim().slice(0, 60),
    href: resolveHref(String(getSetting("hero_cta1_href") ?? ""), "/motoren"),
  };
  const cta2 = {
    label: String(getSetting("hero_cta2_label") ?? "").trim().slice(0, 60),
    href: resolveHref(String(getSetting("hero_cta2_href") ?? ""), "/inkoop"),
  };

  // The pre-#36 header was exactly: sticky + solid. Compose the position prefix from the
  // separate flag so `solid` + default settings reproduces that string byte-for-byte.
  const headerClass = (sticky ? "sticky top-0 " : "") + "z-40 " + STYLE_CLASSES[style];

  return {
    headerClass,
    sticky,
    // when the owner disabled stickiness the header scrolls away with the page — no swap needed
    scrollSolidClass: sticky && scrollSolidEnabled ? "sticky top-0 z-40 bg-ink/90 backdrop-blur border-b border-edge" : undefined,
    heroOverlayClass,
    heroTitle: title,
    heroSubtitle: subtitle,
    cta1,
    cta2,
  };
}
