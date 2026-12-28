/** Which brand images the PUBLIC site should render right now — wizard-preview cookie first,
 * published settings second. Owner request 2026-12-29: every choice in the Storefront Appearance
 * Customizer must be visible in the concept in realtime, so the four image picks AND the logo width
 * ride the wizpreview cookie; this module resolves them for all public consumers (root layout
 * metadata, public layout TopNav, home hero, footer) through ONE validated path.
 *
 * Security: rels coming from the cookie are re-checked against disk via isBrandMediaRel (exists,
 * inside uploads/, correct category dir) — a hand-edited cookie can never point outside the upload
 * tree. A pick that fails validation silently falls back to the published value. */
import { cookies } from "next/headers";
import { WIZPREVIEW_COOKIE, parseWizardPreview, type WizardPreviewState } from "./storefront-wizard";
import { isBrandMediaRel } from "./uploads";
import { getSetting } from "./db";

export interface EffectiveBranding {
  /** Relative upload paths ("brand/logo/x.png") or "" when nothing is picked (bundled fallback). */
  logo: string;
  favicon: string;
  hero: string;
  footer: string;
  /** null = not decided anywhere → caller applies its own default (e.g. 0 = auto width). */
  logoWidth: number | null;
}

/** Parse the wizpreview cookie of the CURRENT request. Returns null when absent/invalid. */
export async function getPreviewState(): Promise<WizardPreviewState | null> {
  try {
    return parseWizardPreview((await cookies()).get(WIZPREVIEW_COOKIE)?.value);
  } catch {
    return null; // cookies() throws outside a request context — treat as no preview
  }
}

function validPick(rel: string): string {
  return rel && isBrandMediaRel(rel) ? rel : "";
}

/** Resolve effective branding from an already-parsed preview state (may be null). */
export function resolveBranding(preview: WizardPreviewState | null): EffectiveBranding {
  const pa = preview?.assets;
  const pickOrPublished = (draft: string | undefined, key: string) => {
    if (draft !== undefined && draft !== "") {
      const v = validPick(draft);
      if (v) return v; // draft pick wins while it exists on disk
    }
    const published = getSetting(key);
    return published && isBrandMediaRel(published) ? published : "";
  };
  const publishedWidth = Number(getSetting("brand_logo_width")) || 0;
  return {
    logo: pickOrPublished(pa?.logo, "brand_logo"),
    favicon: pickOrPublished(pa?.favicon, "brand_favicon"),
    hero: pickOrPublished(pa?.hero, "brand_hero"),
    footer: pickOrPublished(pa?.footer, "brand_footer"),
    logoWidth: pa ? pa.width : publishedWidth || null,
  };
}

/** One-call convenience for server components: read + parse + resolve in one go. */
export async function resolveBrandingNow(): Promise<EffectiveBranding> {
  return resolveBranding(await getPreviewState());
}