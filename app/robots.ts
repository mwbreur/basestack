import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

/**
 * Issue #38A — full-crawl robots.txt (the public site is meant to be indexed)
 * with a pointer to the sitemap. Because NEXT_PUBLIC_ORIGIN carries the full
 * public base (sub-path mount included, see DEPLOY.md), the sitemap URL here
 * is correct on single-host, root- and portal-mounted deployments alike.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
