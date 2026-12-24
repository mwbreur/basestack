import type { Metadata } from "next";
import { site } from "./site";
import { getHours } from "./hours";
import { absPath } from "./absPath";

/**
 * Issue #38A — per-route SEO metadata for the public site.
 *
 * URL model (see DEPLOY.md): NEXT_PUBLIC_ORIGIN must be the full public base
 * URL; when the app is mounted under a sub-path, BOTH NEXT_PUBLIC_ORIGIN and
 * BASE_PATH carry that mount (DEPLOY.md troubleshooting table). absPath()
 * re-adds the mount to app-relative paths, and new URL(path, origin) resolves
 * only scheme+host from its base — so exactly one copy of the mount ends up
 * in every absolute URL we generate, whatever the deployment shape.
 *
 * Regression tests (scripts/test-seo.mjs) assert path SUFFIXES, never literal
 * prefixes, so they stay valid whether the app is mounted at the domain root
 * or below a sub-path.
 */

/** Public origin of this installation (scheme://host[/mount]), without trailing slash. */
export function publicOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_ORIGIN ?? "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  // Unset (fresh CI checkout, early dev): fall back to a local origin so pages
  // keep rendering. Production installs must set NEXT_PUBLIC_ORIGIN (.env.local).
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** Absolute public URL for an app-relative path. "" or "/" resolves to the site root. */
export function absoluteUrl(path: string): string {
  if (!path || path === "/") return publicOrigin();
  return new URL(absPath(path), publicOrigin()).href;
}

export interface PageSeoInput {
  /** Localized page title; also used for the og:title / twitter title. */
  title: string;
  /** Optional description; falls back to the site tagline. */
  description?: string;
  /** App-relative path of the page (e.g. "/contact") — drives canonical + OG url. */
  path: string;
  /** Optional app-relative image override for the OG/Twitter card. */
  image?: string;
}

/**
 * Builds the complete Metadata block (title, description, canonical,
 * OpenGraph, Twitter) for one public route. Every page under app/(public)
 * should export generateMetadata() from this helper so metadata stays
 * consistent and reviewable in one place.
 */
export function pageSeo({ title, description, path, image }: PageSeoInput): Metadata {
  const canonical = absoluteUrl(path);
  const ogImage = image ? absoluteUrl(image) : absoluteUrl("/banner.jpg");
  const desc = description ?? site.tagline;
  return {
    title,
    description: desc,
    alternates: { canonical },
    openGraph: {
      type: "website",
      title,
      description: desc,
      url: canonical,
      siteName: site.name,
      locale: "nl_NL",
      images: [{ url: ogImage }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: desc,
      images: [ogImage],
    },
  };
}

const SCHEMA_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * schema.org LocalBusiness JSON-LD built from the live admin settings
 * (lib/site.ts) + opening hours (lib/hours.ts). Rendered on every public
 * page via <LocalBusinessJsonLd /> so search engines see consistent,
 * ever-fresh business data — no hardcoded name/address/hours anywhere.
 */
export function localBusinessJsonLd(): Record<string, unknown> {
  const addr = site.address;
  const hours = getHours(); // [{label, time}] — index 0 = Monday … 6 = Sunday (lib/hours.ts)
  const openingHoursSpecification = hours.flatMap((row, i) => {
    const m = row.time.match(/^(\d{1,2}:\d{2})\s*(?:–|-|tot)\s+(\d{1,2}:\d{2})$/);
    return m
      ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: SCHEMA_DAY_NAMES[i], opens: m[1].padStart(5, "0"), closes: m[2].padStart(5, "0") }]
      : []; // either "gesloten" or an unreadable value → no spec for that day
  });
  const socials = Object.values(site.socials).filter((v) => v && v !== "#");
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: site.name,
    description: site.tagline,
    url: publicOrigin(),
    image: absoluteUrl("/banner.jpg"),
    telephone: site.phone,
    email: site.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: addr.street,
      postalCode: addr.zip,
      addressLocality: addr.city,
      addressCountry: addr.country,
    },
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
    ...(socials.length ? { sameAs: socials } : {}),
  };
}
