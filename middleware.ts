import { NextResponse, type NextRequest } from "next/server";
import { absPath } from "@/lib/absPath";

/**
 * Fast admin gate (edge-safe): cookie present + payload decodable + not expired.
 * Signature verification happens server-side (lib/auth) where node:crypto is available —
 * middleware only spares unauthenticated visitors a round trip to the login page.
 *
 * NOTE: unlike server-component redirect(), middleware redirects do NOT get
 * basePath auto-prepended, so targets must go through absPath() when the app
 * is mounted under a sub-path (see lib/absPath.ts).
 */
const COOKIE = "ms_session";

function decodePayload(token: string): { sub?: string; exp?: number } | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(escape(atob(b64 + "===".slice((b64.length + 3) % 4))));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/admin")) return NextResponse.next();
  if (pathname === "/admin/login" || pathname.startsWith("/admin/api")) return NextResponse.next();

  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL(absPath("/admin/login"), req.url));

  const payload = decodePayload(token);
  if (typeof payload?.sub === "string" && typeof payload.exp === "number" && payload.exp * 1000 > Date.now()) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL(absPath("/admin/login"), req.url));
}

export const config = { matcher: ["/admin/:path*"] };
