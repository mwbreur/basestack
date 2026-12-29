import type { MetadataRoute } from "next";
import { listBikes } from "@/lib/db";
import { absoluteUrl } from "@/lib/seo";

/**
 * Issue #38A — public sitemap. Every route under app/(public) is listed here;
 * add new public pages to STATIC_PATHS below (keep in sync with the router).
 * URLs are built through lib/seo so they carry exactly one mount prefix no
 * matter how the app is deployed (see DEPLOY.md: NEXT_PUBLIC_ORIGIN and
 * BASE_PATH must both contain the full sub-path when mounted below one).
 */

/** Routes that always exist, independent of admin content. */
const STATIC_PATHS = ["/motoren", "/contact", "/over", "/onderhoud", "/inkoop", "/privacy", "/voorwaarden"] as const;

export const dynamic = "force-dynamic"; // reflect inventory + settings edits immediately

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const staticEntries: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    ...STATIC_PATHS.map((p) => ({ url: absoluteUrl(p), changeFrequency: "weekly" as const, priority: 0.7 })),
  ];

  // Bike detail pages are content, not routes: list them only when they exist.
  // Best-effort — a missing/locked database must never take the sitemap down.
  let bikeEntries: MetadataRoute.Sitemap = [];
  try {
    bikeEntries = listBikes({scope:"public"})
      .filter((b) => !b.hidden)
      .map((b) => ({ url: absoluteUrl(`/motoren/${b.slug}`), lastModified, changeFrequency: "weekly" as const, priority: 0.6 }));
  } catch { /* db not reachable yet (first boot) — static routes only */ }

  return [...staticEntries, ...bikeEntries];
}
