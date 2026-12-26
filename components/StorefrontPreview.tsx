"use client";

/** Real-site iframe preview for the Storefront Appearance Wizard.
 *
 * The public root layout reads a session cookie (wizpreview=<encoded draft>) and renders the REAL
 * site with that draft instead of the published settings — so an iframe of the actual homepage IS
 * the preview; no abstract mock is needed, and it can never drift from what publishing produces.
 * This component writes/clears the cookie, then reloads the frame: Draft = the unpublished config,
 * Live = exactly what is published right now. Cookie-based because Next does not pass searchParams
 * to the root layout. The device toggle only narrows the wrapper — it never reloads anything. */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { t, type AdminLang } from "@/lib/admin-i18n";
import { encodeWizardPreview, WIZPREVIEW_COOKIE } from "@/lib/storefront-wizard";
import type { WizardConfig } from "@/lib/storefront-wizard";

type PreviewMode = "draft" | "live";
type DeviceKind = "desktop" | "tablet" | "mobile";

const DEVICE_OPTIONS: readonly { value: DeviceKind; labelKey: string }[] = [
  { value: "desktop", labelKey: "wiz.preview.desktop" },
  { value: "tablet", labelKey: "wiz.preview.tablet" },
  { value: "mobile", labelKey: "wiz.preview.mobile" },
];

/** Wrapper width per device — the frame content is device-independent, only this cap changes. */
const DEVICE_WIDTH: Record<DeviceKind, string> = {
  desktop: "w-full",
  tablet: "mx-auto w-full max-w-[768px]",
  mobile: "mx-auto w-full max-w-[390px]",
};

const FRAME_CLS = "w-full h-[560px] bg-ink border border-edge rounded-b-xl";

export function StorefrontPreview({ config, lang }: { config: WizardConfig; lang: AdminLang }) {
  const [mode, setMode] = useState<PreviewMode>("draft");
  const [device, setDevice] = useState<DeviceKind>("desktop");
  // BASE_PATH is server-only (not inlined into browser bundles), so the mount path is learned at
  // runtime from next/link — it prefixes basePath onto any internal href. A hidden resolver anchor
  // gives us that href; until it resolves, the frame stays a placeholder instead of loading "/"
  // (which would be the 404 page on subpath deploys like /unsloth/basestack).
  const [base, setBase] = useState<string | null>(null);
  const resolverRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const href = resolverRef.current?.getAttribute("href");
    if (href) setBase(href);
  }, []);
  // Bumped after every cookie write so the iframe reloads exactly once per change — and never before
  // the cookie is in place. Until then a same-size placeholder holds the space (no published-flash).
  const [nonce, setNonce] = useState(0);
  const encoded = encodeWizardPreview(config);

  useEffect(() => {
    if (mode === "draft") {
      // Session cookie (no max-age): dies with the browser, nothing persists server-side.
      document.cookie = `${WIZPREVIEW_COOKIE}=${encoded}; path=/; SameSite=Lax`;
    } else {
      document.cookie = `${WIZPREVIEW_COOKIE}=; path=/; SameSite=Lax; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    }
    setNonce((n) => n + 1);
  }, [mode, encoded]);

  return (
    <div>
      {/* toolbar: draft/live segmented toggle + device segmented toggle + open-in-new-tab link */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        <div className="flex gap-1.5" role="group" aria-label={t(lang, "wiz.preview.draft")}>
          {(["draft", "live"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
              className={`rounded-lg border px-3 py-1 text-[11px] transition-colors ${mode === m ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
              {m === "draft" ? t(lang, "wiz.preview.draft") : t(lang, "wiz.preview.live")}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5" role="group" aria-label={t(lang, "wiz.preview.device")}>
          {DEVICE_OPTIONS.map((d) => (
            <button key={d.value} type="button" onClick={() => setDevice(d.value)} aria-pressed={device === d.value}
              className={`rounded-lg border px-3 py-1 text-[11px] transition-colors ${device === d.value ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
              {t(lang, d.labelKey)}
            </button>
          ))}
        </div>
        <Link href="/" target="_blank" rel="noopener" title={t(lang, "wiz.preview.open")} aria-label={t(lang, "wiz.preview.open")}
          className="ml-auto rounded-lg border border-edge px-2.5 py-1 text-[13px] leading-none text-body transition-colors hover:border-volt/60 hover:text-volt">
          ⧉
        </Link>
      </div>

      {/* hidden basePath resolver — never interactive, never visible */}
      <Link href="/" ref={resolverRef} aria-hidden tabIndex={-1} className="hidden" />

      <p className="mb-1.5 text-[10px] leading-snug text-body/60">{t(lang, "wiz.preview.hint")}</p>

      {/* frame: overflow-x hidden so the tablet/mobile caps never cause a scrollbar; width animates */}
      <div className="overflow-x-hidden">
        <div className={`transition-[max-width] duration-300 ease-out ${DEVICE_WIDTH[device]}`}>
          {nonce > 0 && base !== null ? (
            <iframe title={mode === "draft" ? t(lang, "wiz.preview.draft") : t(lang, "wiz.preview.live")}
              src={base} key={nonce} className={FRAME_CLS} />
          ) : (
            <div aria-hidden className={FRAME_CLS} />
          )}
        </div>
      </div>
    </div>
  );
}
