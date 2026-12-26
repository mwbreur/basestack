import { requirePerm } from "@/lib/auth";
import { listNewsletterSubscribers } from "@/lib/db";

export const dynamic = "force-dynamic";

/** CSV export of the subscriber list (optionally filtered with ?q=). Gated like the page. */
export async function GET(req: Request): Promise<Response> {
  await requirePerm("settings");
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const rows = listNewsletterSubscribers(q);
  // BOM so Excel opens UTF-8 correctly; CRLF per RFC 4180.
  const csv = "\uFEFF" + ["email,signed_up", ...rows.map((r) => `${r.email},${new Date(r.created_at * 1000).toISOString()}`)].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nieuwsbrief.csv"`,
      "Cache-Control": "no-store",
    },
  });
}