import { localBusinessJsonLd } from "@/lib/seo";

/**
 * Renders the schema.org LocalBusiness JSON-LD block (name, address, phone,
 * opening hours, social links) built live from admin settings — lib/site.ts
 * + lib/hours.ts. Mounted once per public page by app/(public)/page.tsx and
 * each inner route so every public URL carries the same business identity.
 *
 * NOTE: app/(public)/layout.tsx is reserved for the announcement strip
 * (issue #38B, commit da7f1d1) — do not render this from there.
 */
export function LocalBusinessJsonLd() {
  // Escape "<" so no admin-edited value can break out of the script content
  // context; JSON.parse still yields the original string ("\u003c" is a valid escape).
  const json = JSON.stringify(localBusinessJsonLd()).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
