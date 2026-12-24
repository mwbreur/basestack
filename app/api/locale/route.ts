import { NextResponse } from "next/server";
import { PUBLIC_LANGS, normalizePublicLang, COOKIE_NAME, COOKIE_MAX_AGE, type PublicLang } from "@/lib/public-i18n";

/**
 * Issue #40: public-site language preference. The visitor's choice is stored in
 * a plain (non-httpOnly) cookie so client chrome can read it too; the server
 * re-renders the current URL after the switch, which keeps the visitor on the
 * same page (acceptance criterion: switching preserves the content page).
 */
export async function POST(req: Request) {
  let lang: unknown = "nl";
  try {
    const body = await req.json();
    if (body && typeof body === "object") lang = (body as { lang?: unknown }).lang;
  } catch {
    // non-JSON body: fall through with the default below
  }
  // Reject anything outside the supported set instead of coercing it: an
  // unsupported choice should surface as a 400, not silently fall back.
  const raw = typeof lang === "string" ? (lang.trim() as PublicLang) : null;
  if (!raw || !PUBLIC_LANGS.includes(raw)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const normalized = normalizePublicLang(raw);
  const res = NextResponse.json({ ok: true, lang: normalized });
  // Path "/" so the preference survives navigation; sameSite lax is enough for a
  // plain preference cookie (no CSRF risk: nothing here mutates data).
  res.headers.append(
    "Set-Cookie",
    `${COOKIE_NAME}=${normalized}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`,
  );
  return res;
}
