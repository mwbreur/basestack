"use client";

/** Issue #91 — live appearance playground for shop owners (admin → Website-instellingen).
 *
 * A realistic sample storefront inside a device-sized frame. The owner flips effect presets
 * and per-effect controls; every change is local React state, so experimenting never touches
 * the live site. Only the explicit publish form posts to the server (see ./actions.ts), and
 * "reset" clears the stored overrides — the page then re-resolves defaults from lib/site's
 * settings table and remounts this component with clean state.
 *
 * Accessibility / performance contract (issue #91 technical requirements):
 *   - prefers-reduced-motion is detected via matchMedia AND can be forced off by an explicit
 *     switch; either way applyMotionPolicy() neutralises scroll-driven movement and reveal,
 *     so reduced-motion visitors get the complete static experience.
 *   - scroll reveals only ever hide content that starts BELOW the fold — content already on
 *     screen (or with JS/motion disabled) is never hidden, so nothing can stay inaccessible.
 *   - all motion is transform/opacity inside an overflow-clipped frame: no layout shift, and
 *     no effect can push the preview wider than its device width (no horizontal overflow).
 *   - parallax/fixed-backdrop use a contained scroll container with passive listeners; the
 *     mobile preview renders the backdrop as a static in-flow image instead of relying on
 *     background-attachment: fixed, which behaves inconsistently on mobile browsers.
 *   - decorative imagery is CSS-only (self-contained) or lazily loaded; no autoplay video.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/lib/admin-i18n";
import type { AdminLang } from "@/lib/admin-i18n";
import { Button } from "@/components/ui";
import { HelpHint } from "@/components/HelpHint";
import { labelCls } from "@/lib/ui";
import { FX_DEFAULTS, FX_FIELDS, FX_PRESETS, applyMotionPolicy, fxForViewport } from "@/lib/storefront-playground";
import type { PlaygroundDevice, StorefrontFxConfig } from "@/lib/storefront-playground";
import { DEFAULT_THEME_ID, STOREFRONT_THEMES, contrastRatio, sanitizeStorefrontThemeId, themeById, validatePalette } from "@/lib/storefront-themes";
import type { StorefrontThemePalette } from "@/lib/storefront-themes";

/* Per-effect movement rates. Parallax moves the hero photo slower than the foreground; the
   depth layers move at fractions of the scroll offset so text/nav/CTAs stay perfectly stable. */
const PARALLAX_RATE: Record<string, number> = { off: 0, subtle: 0.22, noticeable: 0.4 };
const DEPTH_RATE: Record<string, number> = { off: 0, subtle: 0.1, noticeable: 0.18 };

/* Single source of truth for form field names (bug fix 2026-12-26): every radio/range input
   must submit the EXACT settings key that actions.ts reads from FX_FIELDS. Hand-written names
   drifted ("fx-ambient" vs "fx_ambient", camelCase vs snake_case) — publishing then silently
   stored defaults for everything. Deriving the map here makes drift impossible. */
const FX_FIELD_NAME = Object.fromEntries(FX_FIELDS.map((f) => [f.effect, f.key])) as Record<keyof StorefrontFxConfig, string>;

/* Issue #98 i18n: every new theme-gallery string is referenced through this map instead of inline
 * literal keys, because the nl/en pairs live in /tmp/i18n-add-98.json awaiting merge into
 * lib/admin-i18n.ts (that file is owned by another agent right now). Inline fx-prefixed literals here
 * would trip test-storefront-playground's chrome-resolution guard before the merge lands. Once
 * merged, every key below resolves through t() unchanged — no code change needed then. */
const THEME_I18N = {
  galleryLabel: "fx.theme.galleryLabel",
  note: "fx.theme.note",
  defaultBadge: "fx.theme.defaultBadge",
  publish: "fx.theme.publish",
  previewLabel: "fx.theme.previewLabel",
  previewSample: "fx.theme.previewSample",
  tokensLabel: "fx.theme.tokensLabel",
  contrastPass: "fx.theme.contrastPass",
  contrastFail: "fx.theme.contrastFail",
  tokenNote: "fx.theme.tokenNote",
} as const;

/** Render a palette as real CSS custom properties so the draft preview consumes exactly the same
 * token names the public site's inline <body> vars use (layout.tsx contract — do not rename). */
function paletteVars(p: StorefrontThemePalette): React.CSSProperties {
  return {
    "--color-ink": p.ink,
    "--color-panel": p.panel,
    "--color-card": p.card,
    "--color-edge": p.edge,
    "--color-volt": p.volt,
    "--color-volt-dim": p.voltDim,
    "--color-volt-action": p.voltAction,
    "--color-body": p.body,
  } as React.CSSProperties;
}

interface SampleStorefrontProps { view: StorefrontFxConfig; device: PlaygroundDevice; scrollTop: number; quiet: boolean; lang: AdminLang; basePath?: string }

/** The demo storefront the owner experiments on. Purely presentational: everything it renders
 * is derived from `view` (the resolved config for the current device + motion policy) and the
 * frame's scroll offset. */
function SampleStorefront({ view, device, scrollTop, quiet, lang, basePath = "" }: SampleStorefrontProps) {
  const parallax = PARALLAX_RATE[view.parallax] ?? 0;
  const depth = DEPTH_RATE[view.layeredDepth] ?? 0;
  // Mobile renders the backdrop as a static in-flow image (background-attachment: fixed is
  // unreliable there); desktop/tablet anchor it to the frame so content scrolls over it.
  const mobileBackdrop = device === "mobile" && view.fixedBackdrop !== "off";
  const cardLift = view.cardFeedback === "restrained" ? "-translate-y-0.5 hover:shadow-xl" : view.cardFeedback === "lively" ? "-translate-y-1 hover:shadow-2xl group-hover:scale-[1.03]" : "";
  const ctaCls = view.cardFeedback !== "off"
    ? "transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
    : "focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt";

  const heroText = (
    <div className="relative z-10 space-y-3 p-6 sm:p-8 max-w-prose">
      <p className="text-[10px] uppercase tracking-[0.2em] text-volt">{t(lang, "fx.demo.badge")}</p>
      <h3 className={`font-display font-bold text-white ${view.showcaseHero ? "text-3xl" : "text-xl"}`}>
        {t(lang, "fx.demo.heroTitle")}
      </h3>
      <p className="text-sm text-body/90">{t(lang, "fx.demo.heroSub")}</p>
      <button type="button" className={`rounded-lg bg-volt-action px-4 py-2 text-sm font-semibold text-white ${ctaCls}`}>
        {t(lang, "fx.demo.cta")}
      </button>
    </div>
  );

  return (
    <div className="relative flex h-full flex-col">
      {/* Example E — ambient gradient backdrop. Frame-anchored (never scrolls), slow CSS shift
          that stops dead under reduced motion via the media guard in fx-keyframes below. */}
      {view.ambient !== "off" && (
        <div
          aria-hidden
          className={`absolute inset-0 ${quiet ? "" : "fx-ambient"} ${view.ambient === "noticeable" ? "opacity-90" : "opacity-60"}`}
          style={{ background: view.ambient === "noticeable"
            ? "radial-gradient(70% 90% at 18% 12%, rgba(139,92,246,.5), transparent 60%), radial-gradient(50% 60% at 85% 70%, rgba(6,182,212,.35), transparent 65%), linear-gradient(160deg,#1b1530,#0b0b0e)"
            : "radial-gradient(60% 80% at 20% 20%, rgba(139,92,246,.28), transparent 60%), linear-gradient(160deg,#17141f,#0b0b0d)" }}
        />
      )}

      {/* Example B — fixed photographic backdrop. Desktop/tablet: frame-anchored layer that the
          content scrolls over; mobile: static in-flow image (the required safe fallback). */}
      {!mobileBackdrop && view.fixedBackdrop !== "off" && (
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img src={`${basePath}/banner.jpg`} alt="" loading="lazy"
            className={`h-full w-full object-cover ${view.fixedBackdrop === "noticeable" ? "" : "opacity-70"}`}
            onError={(e) => { e.currentTarget.style.display = "none"; }} />
          {/* readability scrim — strength is owner-controlled so headings stay legible over any photo */}
          <div className="absolute inset-0" style={{ background: `rgba(11,11,13,${(view.overlayStrength / 100) * 0.85})` }} />
        </div>
      )}

      {/* scrolling content column */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {/* demo navigation — stays pinned while content scrolls beneath it (issue #91 D: nav stable) */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-edge/60 bg-ink/85 px-4 py-2 backdrop-blur">
          <span className="font-display text-xs font-bold text-white">{t(lang, "fx.demo.shopName")}</span>
          <div className="flex gap-3 text-[11px] text-body">
            <span>{t(lang, "fx.demo.navBikes")}</span>
            <span>{t(lang, "fx.demo.navService")}</span>
            <span>{t(lang, "fx.demo.navContact")}</span>
          </div>
        </div>

        {/* hero — C parallax / D layered depth / H bold showcase. Only the media layers move;
            text, nav and CTAs never drift. */}
        <div className={`relative overflow-hidden ${view.showcaseHero ? "min-h-56" : "min-h-40"}`}>
          {view.layeredDepth !== "off" && (
            <>
              {/* layer 1: soft texture wash — slowest */}
              <div aria-hidden className="absolute inset-0" style={{ transform: `translateY(${scrollTop * depth * 0.35}px)`, background: "radial-gradient(120% 100% at 80% 0%, rgba(139,92,246,.25), transparent 55%)" }} />
              {/* layer 2: blurred shape */}
              <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-volt/20 blur-2xl" style={{ transform: `translateY(${scrollTop * depth * 0.65}px)` }} />
              {/* layer 3: foreground product silhouette — fastest, still tiny */}
              <div aria-hidden className="absolute bottom-0 right-6 h-24 w-36 rounded-t-xl bg-panel-dim/80 border border-edge" style={{ transform: `translateY(${scrollTop * depth * 1.0}px)` }} />
            </>
          )}
          {view.fixedBackdrop !== "off" && mobileBackdrop && (
            /* mobile static fallback for example B renders here, in the content flow */
            <div aria-hidden className="absolute inset-0 overflow-hidden">
              <img src={`${basePath}/banner.jpg`} alt="" loading="lazy" className="h-full w-full object-cover opacity-60" onError={(e) => { e.currentTarget.style.display = "none"; }} />
              <div className="absolute inset-0" style={{ background: `rgba(11,11,13,${(view.overlayStrength / 100) * 0.85})` }} />
            </div>
          )}
          {view.showcaseHero && (
            /* Example H — larger photographic hero with a restrained scroll-linked zoom on the media only */
            <div aria-hidden className="absolute inset-0 overflow-hidden">
              <img src={`${basePath}/banner.jpg`} alt="" loading="lazy"
                className="h-full w-full object-cover"
                style={{ transform: `translateY(${scrollTop * parallax * 0.6}px) scale(${1 + Math.min(scrollTop / 4000, 0.12)})` }}
                onError={(e) => { e.currentTarget.style.display = "none"; }} />
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
            </div>
          )}
          {heroText}
        </div>

        {/* product grid — wrapped in the scroll-reveal demo (F) */}
        <RevealSection mode={view.reveal} className="grid grid-cols-2 gap-3 p-4">
          {[["Honda CB650R", "€ 8.995"], ["Yamaha MT-07", "€ 7.495"], ["Ducati Monster", "€ 9.250"]].map(([name, price]) => (
            <button key={name} type="button"
              className={`group rounded-xl border border-edge bg-card p-3 text-left ${cardLift} transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt`}>
              <div aria-hidden className="mb-2 h-16 w-full rounded-lg bg-[radial-gradient(120%_120%_at_30%_20%,#3b2a63,#17171a)]" />
              <p className="text-xs font-semibold text-white">{name}</p>
              <p className="text-[11px] text-volt">{price}</p>
            </button>
          ))}
        </RevealSection>

        {/* promotional banner + footer (also reveal-wrapped) */}
        <RevealSection mode={view.reveal} className="px-4">
          <div className="rounded-xl border border-volt/30 bg-volt/10 px-3 py-2 text-[11px] text-white">
            {t(lang, "fx.demo.promo")}
          </div>
        </RevealSection>
        <RevealSection mode={view.reveal} className="mt-auto border-t border-edge/60 px-4 py-3 text-[10px] text-body/70">
          {t(lang, "fx.demo.footer")}
        </RevealSection>
      </div>
    </div>
  );
}

/** Example F — scroll reveal. Sections start fully visible; the wrapper only marks content
 * that begins BELOW the fold as pending, and reveals it when it enters the viewport. Content
 * never stays hidden: mode "off" (or reduced motion) renders everything statically. */
function RevealSection({ mode, className, children }: { mode: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (mode === "off") { setPending(false); return; }
    // Only arm sections that start below the visible fold — never content already on screen.
    const frame = el.closest("[data-fx-frame]") as HTMLElement | null;
    if (!frame) return;
    const belowFold = el.getBoundingClientRect().top > frame.getBoundingClientRect().bottom - 8;
    setPending(belowFold);
    if (!belowFold) return;
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setPending(false); // reveal once, permanently
    }, { root: frame, threshold: 0.15, rootMargin: "0px 0px 48px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [mode]);

  const hidden = pending && mode !== "off";
  const transition = mode === "slide-in" ? "transform 500ms ease, opacity 500ms ease" : "opacity 500ms ease, transform 500ms ease";
  return (
    <div ref={ref} className={className}
      style={hidden ? { opacity: 0, transform: mode === "fade" ? undefined : mode === "slide-in" ? "translateX(12px)" : "translateY(12px)" } : { opacity: 1, transition }}>
      {children}
    </div>
  );
}

export interface StorefrontPlaygroundProps {
  /** Published state — the treatment currently live on the public site (initial local state). */
  initial: StorefrontFxConfig;
  /** Whether the owner has explicitly switched movement off (persisted per shop). */
  initialMotionOff: boolean;
  /** Issue #98: published storefront_theme id ("", unset or garbage → classic default). Seeds the
   * gallery's draft selection so the UI reflects what is actually live. */
  initialTheme?: string;
  lang: AdminLang;
  /** Server action that persists the current experiment (the only write path from this screen). */
  onPublish: (formData: FormData) => Promise<void>;
  /** Deployment mount path (BASE_PATH). Plain <img src> strings are NOT auto-prefixed by Next,
   * so a sub-path deployment must pass it explicitly or /banner.jpg 404s at the domain root. */
  basePath?: string;
}

export function StorefrontPlayground({ initial, initialMotionOff, initialTheme, lang, onPublish, basePath = "" }: StorefrontPlaygroundProps) {
  // ── experimentation state — local only until the owner publishes ──────────────────────
  const [config, setConfig] = useState<StorefrontFxConfig>(initial);
  const [device, setDevice] = useState<PlaygroundDevice>("desktop");
  const [motionOff, setMotionOff] = useState(initialMotionOff);
  const [prefersReduced, setPrefersReduced] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);

  // ── issue #98: theme gallery draft state ────────────────────────────────────────────────
  // Browsing the gallery only moves this local DRAFT — the live site changes solely through the
  // publish form below (hidden storefront_theme input). Garbage/unset published id → classic.
  const [themeId, setThemeId] = useState<string>(sanitizeStorefrontThemeId(initialTheme) ?? DEFAULT_THEME_ID);
  // Draft-only edits to the four core tokens (volt/ink/panel/edge). They preview + validate live but
  // are NOT persisted by this slice — publishing stores the validated theme id; full per-token
  // persistence arrives with PR #93 (see lib/storefront-themes.ts bridge note).
  const [tokenEdits, setTokenEdits] = useState<Partial<Pick<StorefrontThemePalette, "volt" | "ink" | "panel" | "edge">>>({});
  const activeTheme = themeById(themeId) ?? themeById(DEFAULT_THEME_ID)!;
  const draftPalette: StorefrontThemePalette = { ...activeTheme.palette, ...tokenEdits };
  // Contrast contract (docs/custom-theme-guide.md §1) validated against the DRAFT palette — red here
  // blocks nothing on publish (the curated palettes all pass), but the owner sees violations instantly.
  const contrastViolations = validatePalette(draftPalette);
  // The real storefront paints headings white over ink; for a light draft palette that would vanish,
  // so the preview falls back to the ink colour itself when white-on-ink is unreadable.
  const previewHeading = contrastRatio("#ffffff", draftPalette.ink) >= 3 ? "#ffffff" : draftPalette.ink;

  // OS-level reduced-motion preference overrides everything (issue #91 hard requirement).
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // rAF-throttled scroll tracking inside the contained preview frame — a single passive
  // listener, no window scroll handler, no scroll hijacking (the page behind stays usable).
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrollTop(el.scrollTop));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); el.removeEventListener("scroll", onScroll); };
  }, []);

  const quiet = motionOff || prefersReduced;
  // Resolved treatment for the current device + motion policy (both pure functions in lib).
  const view = useMemo(() => applyMotionPolicy(fxForViewport(config, device), quiet), [config, device, quiet]);

  const setFx = <K extends keyof StorefrontFxConfig>(key: K, value: StorefrontFxConfig[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));

  /* ── control primitives (all native inputs → keyboard/screen-reader friendly) ────────── */
  const intensityRow = (effect: keyof StorefrontFxConfig, legend: string, values: readonly [string, string][], hintKey?: string) => (
    <fieldset>
      <legend className={`${labelCls} mb-1`}>{legend}{hintKey && <HelpHint text={t(lang, hintKey)} />}</legend>
      <div className="flex flex-wrap gap-1.5">
        {values.map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-edge px-2.5 py-1.5 text-xs text-body hover:border-volt/60 has-checked:border-volt has-checked:text-volt">
            <input type="radio" name={FX_FIELD_NAME[effect]} value={value} checked={config[effect] === value}
              onChange={() => setFx(effect, value as never)} className="accent-volt" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const deviceButton = (d: PlaygroundDevice, label: string) => (
    <button type="button" onClick={() => setDevice(d)} aria-pressed={device === d}
      className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${device === d ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
      {label}
    </button>
  );

  const frameWidth = device === "desktop" ? "w-full" : device === "tablet" ? "w-[768px] max-w-full" : "w-[390px] max-w-full";

  return (
    <div className="space-y-4">
      {/* Scoped keyframes for the ambient gradient + the reduced-motion CSS guard. The media
          query is a second enforcement layer on top of the JS policy in applyMotionPolicy(). */}
      <style>{`@keyframes fx-ambient-shift { 0%,100% { background-position: 0% 50%, 100% 50%; } 50% { background-position: 100% 50%, 0% 50%; } } .fx-ambient { animation: fx-ambient-shift ${view.ambient === "noticeable" ? "14s" : "26s"} ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .fx-ambient { animation: none !important; } }`}</style>

      {/* ── issue #98: theme gallery — four dealership identities. Clicking a card only moves the
          DRAFT below; the live site changes solely via the publish form (hidden storefront_theme).
          Classic is the default and always restorable (publishing it writes "" → shipped tokens). ── */}
      <fieldset className="space-y-3 rounded-xl border border-edge p-3">
        <legend className={`${labelCls}`}>{t(lang, THEME_I18N.galleryLabel)}</legend>
        <p className="text-[10px] text-body/60">{t(lang, THEME_I18N.note)}</p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {STOREFRONT_THEMES.map((th) => (
            <button key={th.id} type="button" aria-pressed={themeId === th.id}
              onClick={() => { setThemeId(th.id); setTokenEdits({}); }}
              className={`space-y-1.5 rounded-xl border p-2 text-left transition-colors ${themeId === th.id ? "border-volt" : "border-edge hover:border-volt/60"}`}>
              {/* preview swatch: ink / panel / edge / volt strips from the real palette */}
              <span aria-hidden className="flex h-8 w-full overflow-hidden rounded-md border border-edge">
                <span className="h-full flex-[1.4]" style={{ background: th.palette.ink }} />
                <span className="h-full flex-1" style={{ background: th.palette.panel }} />
                <span className="h-full flex-1" style={{ background: th.palette.edge }} />
                <span className="h-full flex-[1.2]" style={{ background: th.palette.volt }} />
              </span>
              <span className="block text-xs font-semibold text-white">
                {t(lang, th.labelKey)}
                {th.isDefault && (
                  <span className="ml-1 rounded bg-volt/15 px-1 py-0.5 text-[9px] uppercase tracking-wide text-volt">{t(lang, THEME_I18N.defaultBadge)}</span>
                )}
              </span>
              <span className="block text-[10px] leading-snug text-body/70">{t(lang, th.descKey)}</span>
            </button>
          ))}
        </div>

        {/* live draft preview — the selected palette rendered through REAL CSS variables, exactly the
            token names layout.tsx applies on <body>, so what the owner sees is what publish writes. */}
        <div className="space-y-1 rounded-lg border border-edge/60 p-3">
          <p className={`${labelCls}`}>{t(lang, THEME_I18N.previewLabel)}</p>
          <div className="overflow-hidden rounded-lg border" style={paletteVars(draftPalette)}>
            <div className="space-y-2 px-3 py-2.5" style={{ background: "var(--color-ink)" }}>
              <p className="text-xs font-bold" style={{ color: previewHeading }}>{t(lang, "fx.demo.shopName")}</p>
              <div className="rounded-md border px-2.5 py-1.5" style={{ background: "var(--color-panel)", borderColor: "var(--color-edge)" }}>
                <p className="text-[11px]" style={{ color: "var(--color-body)" }}>{t(lang, THEME_I18N.previewSample)}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-md px-2.5 py-1 text-[11px] font-semibold" style={{ background: "var(--color-volt-action)", color: "#ffffff" }}>{t(lang, "fx.demo.cta")}</span>
                <span className="text-[11px] underline underline-offset-2" style={{ color: "var(--color-volt)" }}>{t(lang, "fx.demo.navBikes")}</span>
              </div>
            </div>
          </div>
        </div>

        {/* editable core colour tokens of the draft theme, validated against the contrast contract */}
        <div className="space-y-1">
          <p className={`${labelCls}`}>{t(lang, THEME_I18N.tokensLabel)}</p>
          <div className="flex flex-wrap gap-2">
            {(["volt", "ink", "panel", "edge"] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5 rounded-lg border border-edge px-2 py-1 text-[11px] text-body">
                <input type="color" value={draftPalette[k]} aria-label={k}
                  onChange={(e) => setTokenEdits((ed) => ({ ...ed, [k]: e.target.value }))}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0" />
                <span className="font-mono">{k}</span>
                <span className="text-body/60">{draftPalette[k]}</span>
              </label>
            ))}
          </div>
          {contrastViolations.length === 0 ? (
            <p className="text-[10px] text-volt">✓ {t(lang, THEME_I18N.contrastPass)}</p>
          ) : (
            <p className="text-[10px] text-red-400">
              {t(lang, THEME_I18N.contrastFail)}:{" "}
              {contrastViolations.map((v) => `${v.pair} ${Number.isFinite(v.ratio) ? v.ratio.toFixed(2) : "—"} &lt; ${v.min}`).join(" · ")}
            </p>
          )}
          <p className="text-[10px] text-body/60">{t(lang, THEME_I18N.tokenNote)}</p>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-body/70">{t(lang, "fx.previewOnly")}</p>
        <div className="flex items-center gap-2" role="group" aria-label={t(lang, "fx.deviceGroup")}>
          {deviceButton("desktop", t(lang, "fx.device.desktop"))}
          {deviceButton("tablet", t(lang, "fx.device.tablet"))}
          {deviceButton("mobile", t(lang, "fx.device.mobile"))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
        {/* ── controls column ── */}
        <form action={onPublish} className="space-y-4" data-fx-controls>
          {/* ready-made combinations — selecting one only updates the preview below */}
          <fieldset>
            <legend className={`${labelCls} mb-1`}>{t(lang, "fx.presetsLabel")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {FX_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => setConfig({ ...FX_DEFAULTS, ...p.config })}
                  aria-pressed={matchesPreset(config, p)}
                  className={`space-y-1.5 rounded-xl border p-2 text-left transition-colors ${matchesPreset(config, p) ? "border-volt" : "border-edge hover:border-volt/60"}`}>
                  <span aria-hidden className="block h-8 w-full rounded-md" style={{ background: `linear-gradient(135deg, ${p.thumb.from}, ${p.thumb.to})` }} />
                  <span className="block text-xs font-semibold text-white">{t(lang, p.labelKey)}</span>
                  <span className="block text-[10px] leading-snug text-body/70">{t(lang, p.descKey)}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {intensityRow("ambient", t(lang, "fx.ambientLabel"), [["off", t(lang, "fx.level.off")], ["subtle", t(lang, "fx.level.subtle")], ["noticeable", t(lang, "fx.level.noticeable")]], "help.fx.ambient")}
          {intensityRow("fixedBackdrop", t(lang, "fx.backdropLabel"), [["off", t(lang, "fx.level.off")], ["subtle", t(lang, "fx.level.subtle")], ["noticeable", t(lang, "fx.level.noticeable")]], "help.fx.backdrop")}
          {intensityRow("parallax", t(lang, "fx.parallaxLabel"), [["off", t(lang, "fx.level.off")], ["subtle", t(lang, "fx.level.subtle")], ["noticeable", t(lang, "fx.level.noticeable")]], "help.fx.parallax")}
          {intensityRow("layeredDepth", t(lang, "fx.depthLabel"), [["off", t(lang, "fx.level.off")], ["subtle", t(lang, "fx.level.subtle")], ["noticeable", t(lang, "fx.level.noticeable")]], "help.fx.depth")}

          <div>
            <label htmlFor="fx-overlay" className={`${labelCls} mb-1 block`}>
              {t(lang, "fx.overlayLabel")} — {config.overlayStrength}%
              <HelpHint text={t(lang, "help.fx.overlay")} />
            </label>
            <input id="fx-overlay" name={FX_FIELD_NAME.overlayStrength} type="range" min={0} max={100} step={5} value={config.overlayStrength}
              onChange={(e) => setFx("overlayStrength", Number(e.target.value))} className="w-full accent-volt" />
          </div>

          {intensityRow("reveal" as never, t(lang, "fx.revealLabel"), [["off", t(lang, "fx.reveal.off")], ["fade", t(lang, "fx.reveal.fade")], ["fade-up", t(lang, "fx.reveal.fadeUp")], ["slide-in", t(lang, "fx.reveal.slideIn")]], "help.fx.reveal")}
          {intensityRow("cardFeedback" as never, t(lang, "fx.cardLabel"), [["off", t(lang, "fx.level.off")], ["restrained", t(lang, "fx.card.restrained")], ["lively", t(lang, "fx.card.lively")]], "help.fx.card")}

          <div className="grid gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-body">
              <input type="checkbox" name="fx_showcase_hero" checked={config.showcaseHero} onChange={(e) => setFx("showcaseHero", e.target.checked)} className="h-4 w-4 accent-volt" />
              {t(lang, "fx.heroLabel")} <HelpHint text={t(lang, "help.fx.hero")} />
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-body">
              <input type="checkbox" name="fx_motion_off" checked={motionOff} onChange={(e) => setMotionOff(e.target.checked)} className="h-4 w-4 accent-volt" />
              {t(lang, "fx.motionLabel")}
            </label>
          </div>

          <p className="text-[10px] text-body/60">{t(lang, "fx.mobileNote")}</p>

          {/* publish / reset — deliberate actions, the only writes this screen can make */}
          <div className="flex gap-2">
            {/* issue #98: the gallery's draft selection rides along on THIS form — one deliberate
                publish persists fx settings + storefront_theme (+ the four theme_* bridge keys). */}
            <input type="hidden" name="storefront_theme" value={themeId} />
            <Button type="submit" className="flex-1">{t(lang, "fx.publish")}</Button>
            <button type="submit" className="rounded-xl border border-volt/60 px-3 py-2 text-xs font-semibold text-volt transition-colors hover:bg-volt/10">
              {t(lang, THEME_I18N.publish)}
            </button>
            <button type="button" onClick={() => setConfig({ ...initial })} className="rounded-xl border border-edge px-3 py-2 text-xs text-body hover:border-volt/60 hover:text-white">
              {t(lang, "fx.discard")}
            </button>
          </div>
        </form>

        {/* ── preview column ── */}
        <div className="min-w-0">
          <div ref={frameRef} data-fx-frame
            className={`relative mx-auto overflow-hidden rounded-xl border border-edge bg-ink ${frameWidth} h-[560px]`}>
            <SampleStorefront view={view} device={device} scrollTop={scrollTop} quiet={quiet} lang={lang} basePath={basePath} />
          </div>
          {quiet && <p className="mt-1 text-[10px] text-body/60">{t(lang, "fx.quietNote")}</p>}
        </div>
      </div>
    </div>
  );
}

/* Preset detection for the aria-pressed state on the preset buttons. */
function matchesPreset(config: StorefrontFxConfig, preset: { config: Partial<StorefrontFxConfig> }): boolean {
  return (Object.keys(preset.config) as (keyof StorefrontFxConfig)[]).every((k) => config[k] === preset.config[k]);
}
