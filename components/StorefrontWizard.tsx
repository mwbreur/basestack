"use client";

/** Storefront Appearance Customizer — guided 5-step wizard (Admin ▸ Settings ▸ Website-instellingen).
 *
 * The owner walks five sequential steps (base theme → brand assets → color theme → motion &
 * effects → layout) while a live preview on the right renders the CURRENT draft config. Every
 * change is local React state; only the explicit publish form posts to the server, and a
 * separate reset-to-defaults form posts to onReset. Nothing writes until one of those two.
 *
 * State guarantees:
 *   - Undo/redo over an in-memory history stack (cap 25) — every config change pushes the
 *     previous state; redo is cleared by any new edit.
 *   - Draft autosave to localStorage 'basestack-wizard-draft' ({config, completed, step}).
 *     On mount, a stored draft that differs from `initial` is offered via a lightweight banner
 *     (restore / discard). Jumping back between steps never loses state — all state lives above
 *     the step panels.
 *   - The stepper only allows clicking back to completed/current steps (`furthest` tracks how
 *     far the owner has advanced).
 *
 * Publish contract: ONE <form action={onPublish}> carries every draft value as hidden inputs
* with the EXACT settings keys actions.ts reads — fx_* names derived from FX_FIELDS exactly like
* StorefrontPlayground derives FX_FIELD_NAME (single source of truth, no drift), plus the new
 * layout and brand keys plus the colors bridge fields. The reset form is a sibling <form
* action={onReset}> (forms cannot nest) carrying storefront_theme="" so the theme bridge clears.
 */

import { useEffect, useState } from "react";
import { t } from "@/lib/admin-i18n";
import type { AdminLang } from "@/lib/admin-i18n";
import { Button } from "@/components/ui";
import { HelpHint } from "@/components/HelpHint";
import { labelCls } from "@/lib/ui";
import { FX_DEFAULTS, FX_FIELDS } from "@/lib/storefront-playground";
import { STOREFRONT_THEMES, contrastRatio, themeById } from "@/lib/storefront-themes";
import type { StorefrontThemePalette } from "@/lib/storefront-themes";
import { wizardDefaults, LAYOUT_HEADER_VALUES, LAYOUT_CONTAINER_VALUES, LAYOUT_RADIUS_VALUES } from "@/lib/storefront-wizard";
import type { CustomPalette, WizardConfig } from "@/lib/storefront-wizard";

/* Hidden fx input names come straight from FX_FIELDS (f.key) — the same single source of truth
   StorefrontPlayground uses to derive FX_FIELD_NAME, so the two screens can never drift apart.
   Hand-written names drifted before ("fx-ambient" vs "fx_ambient") — deriving them here makes
   drift impossible. */

const DRAFT_KEY = "basestack-wizard-draft";
const HISTORY_CAP = 25;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/* Step count + labels — the stepper renders from this list. */
const STEP_KEYS = ["wiz.step.theme", "wiz.step.assets", "wiz.step.colors", "wiz.step.motion", "wiz.step.layout"] as const;

interface DraftBlob {
  config: WizardConfig;
  completed: boolean[];
  step: number;
}

function readDraft(): DraftBlob | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftBlob>;
    if (!parsed || typeof parsed !== "object" || !parsed.config || typeof parsed.config !== "object") return null;
    return {
      config: parsed.config,
      completed: Array.isArray(parsed.completed) ? parsed.completed.map(Boolean) : [false, false, false, false, false],
      step: typeof parsed.step === "number" && parsed.step >= 0 && parsed.step <= 4 ? parsed.step : 0,
    };
  } catch {
    return null;
  }
}

/** Resolve the effective preview palette: custom colors when mode==='custom', else the selected
 * theme's palette ("" / unknown → classic). Custom palettes only carry the four proven tokens, so
 * the remaining roles derive sensibly for the PREVIEW (the live site bridge is layout.tsx's job). */
function resolvePalette(config: WizardConfig): StorefrontThemePalette {
  if (config.colors.mode === "custom") {
    const c = config.colors.custom;
    return { ink: c.ink, panel: c.panel, card: c.panel, edge: c.edge, volt: c.volt, voltDim: c.volt, voltAction: c.volt, body: "#d4d4d8" };
  }
  const theme = themeById(config.themeId) ?? themeById("classic")!;
  return theme.palette;
}

/** Render a palette as real CSS custom properties — the same token names layout.tsx applies on
 * <body>, so the preview consumes exactly what publish writes (do not rename). */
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

/* Literal Tailwind column classes (full strings so the JIT scan keeps them). */
const GRID_COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

/* ── live preview ───────────────────────────────────────────────────────────────────────────── */

interface PreviewProps {
  config: WizardConfig;
  lang: AdminLang;
  basePath: string;
  device: "desktop" | "mobile";
  displayMode: "standard" | "marquee" | "customFx";
  replayKey: number;
  quiet: boolean; // motionOff || prefers-reduced-motion
}

/** Self-contained mini storefront mock rendered from the current draft config. */
function WizardPreview({ config, lang, basePath, device, displayMode, replayKey, quiet }: PreviewProps) {
  const palette = resolvePalette(config);
  // The real storefront paints headings over ink; fall back to the ink colour itself when white is unreadable.
  const heading = contrastRatio("#ffffff", palette.ink) >= 3 ? "#ffffff" : palette.ink;
  const radiusVar = { sharp: "0px", rounded: "0.75rem", pill: "9999px" }[config.layout.radius];
  const gridNum = typeof config.layout.grid === "number" ? config.layout.grid : 3; // "editorial" previews as 3 columns
  const cols = device === "mobile" ? config.layout.mobileCols : gridNum;
  const editorial = device !== "mobile" && config.layout.grid === "editorial";
  const gridCls = GRID_COLS[Math.min(4, Math.max(1, cols))] ?? GRID_COLS[3];
  const revealActive = !quiet && config.effects.reveal !== "off";
  const revealCls = revealActive ? (config.effects.reveal === "fade" ? "wiz-anim-fade" : "wiz-anim-slide") : "";

  const headerLogo = (
    <span aria-hidden className="flex items-center justify-center rounded border text-[9px] font-bold"
      style={{ width: `${config.assets.logoWidth}px`, maxWidth: "100%", aspectRatio: "4 / 1", borderColor: palette.edge, background: `${palette.volt}22`, color: heading }}>
      LOGO
    </span>
  );

  const nav = (
    <span className="flex gap-3 text-[10px]" style={{ color: palette.body }}>
      <span>{t(lang, "fx.demo.navBikes")}</span>
      <span>{t(lang, "fx.demo.navService")}</span>
      <span>{t(lang, "fx.demo.navContact")}</span>
    </span>
  );

  const cards = [
    { name: "Honda CB650R", price: "€ 8.995" },
    { name: "Yamaha MT-07", price: "€ 7.495" },
    { name: "Ducati Monster", price: "€ 9.250" },
    { name: "Kawasaki Z900", price: "€ 9.850" },
    { name: "Suzuki GSX-8S", price: "€ 8.750" },
    { name: "BMW R 1250 RS", price: "€ 16.900" },
  ];

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden" style={paletteVars(palette)}>
      {/* header — arrangement changes with layout.header */}
      <div className="relative z-10 border-b px-3 py-2" style={{ borderColor: palette.edge, background: palette.panel }}>
        {config.layout.header === "split" && (
          <div className="flex items-center justify-between gap-2">
            {headerLogo}
            {nav}
          </div>
        )}
        {config.layout.header === "centered" && (
          <div className="flex flex-col items-center gap-1.5 py-0.5 text-center">
            {headerLogo}
            {nav}
          </div>
        )}
        {config.layout.header === "minimal" && (
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold" style={{ color: heading }}>{t(lang, "fx.demo.shopName")}</span>
            <span aria-hidden className="text-[13px]" style={{ color: palette.body }}>⋯</span>
          </div>
        )}
      </div>

      {/* scrolling content area */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col" style={{ background: palette.ink }}>
        {/* optional banner behind the hero strip — hidden on error, never required */}
        <div className="relative overflow-hidden">
          <img src={`${basePath}/banner.jpg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-40"
            onError={(e) => { e.currentTarget.style.display = "none"; }} />
          {config.effects.showcaseHero ? (
            <div className="relative px-3 py-5">
              <p className="text-[10px] font-semibold" style={{ color: palette.volt }}>{t(lang, "fx.demo.badge")}</p>
              <p className="mt-1 text-base font-bold leading-tight" style={{ color: heading }}>{t(lang, "fx.demo.heroTitle")}</p>
            </div>
          ) : (
            <div className="relative px-3 py-3">
              <p className="text-[11px]" style={{ color: palette.body }}>{t(lang, "fx.demo.heroSub")}</p>
            </div>
          )}
        </div>

        {/* marquee strip — preview illustration; frozen under reduced motion / motionOff */}
        {displayMode === "marquee" && (
          <div className="overflow-hidden border-y py-1.5" style={{ borderColor: palette.edge, background: `${palette.volt}14` }}>
            <div className={`flex w-max gap-6 px-3 text-[10px] font-semibold ${quiet ? "" : "wiz-marquee-track"}`} style={{ color: palette.volt }}>
              {[0, 1].map((dup) => (
                <span key={dup} aria-hidden={dup === 1} className="flex shrink-0 gap-6 whitespace-nowrap">
                  <span>{t(lang, "fx.demo.shopName")}</span>
                  <span>{t(lang, "fx.demo.navBikes")}</span>
                  <span>{t(lang, "fx.demo.cta")}</span>
                  <span>{t(lang, "fx.demo.promo")}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* product grid — reveal wrapper re-mounts on Replay (key = replayKey) */}
        <div key={replayKey} className={`min-h-0 flex-1 overflow-auto p-3 ${revealCls}`}>
          <div className={`grid gap-2 ${gridCls}`} style={{ gridAutoRows: editorial ? "minmax(0, 1fr)" : undefined }}>
            {cards.map((c, i) => (
              <div key={c.name} className={`flex flex-col rounded border p-2 ${editorial && i === 0 ? "row-span-2" : ""}`}
                style={{ borderColor: palette.edge, background: palette.card, borderRadius: radiusVar }}>
                <span aria-hidden className="mb-1.5 h-10 w-full rounded"
                  style={{ background: `radial-gradient(120% 120% at 30% 20%, ${palette.volt}55, ${palette.panel})` }} />
                <span className="text-[10px] font-semibold leading-tight" style={{ color: heading }}>{c.name}</span>
                <span className="text-[10px]" style={{ color: palette.volt }}>{c.price}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t px-3 py-1.5 text-[9px]" style={{ borderColor: palette.edge, color: palette.body }}>
          {t(lang, "fx.demo.footer")}
        </div>
      </div>

      {/* ambient overlay — soft radial gradient in the draft's accent colour */}
      {config.effects.ambient !== "off" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-20"
          style={{
            opacity: config.effects.ambient === "noticeable" ? 0.9 : 0.5,
            background: `radial-gradient(60% 70% at 20% 15%, ${palette.volt}3d, transparent 60%), radial-gradient(45% 55% at 85% 75%, ${palette.volt}26, transparent 65%)`,
          }} />
      )}
    </div>
  );
}

/* ── small control primitives ─────────────────────────────────────────────────────────────── */

/** Segmented (radio-pill) control — same idiom as the playground's intensityRow, bound to draft state. */
function Segmented({ legend, hintKey, lang, values, current, onSelect }: {
  legend: string;
  hintKey?: string;
  lang: AdminLang;
  values: readonly { value: string; labelKey: string }[];
  current: string;
  onSelect: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className={`${labelCls} mb-1`}>{legend}{hintKey && <HelpHint text={t(lang, hintKey)} />}</legend>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={legend}>
        {values.map((v) => (
          <label key={v.value} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs text-body transition-colors hover:border-volt/60 has-checked:border-volt has-checked:text-volt">
            <input type="radio" name={`wiz-${legend}`} value={v.value} checked={current === v.value}
              onChange={() => onSelect(v.value)} className="accent-volt" />
            {t(lang, v.labelKey)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One wireframe option card: a tiny div-drawn schematic + label. */
function WireCard({ pressed, label, children, onSelect }: {
  pressed: boolean; label: string; children: React.ReactNode; onSelect: () => void;
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onSelect}
      className={`space-y-1.5 rounded-xl border p-2 text-left transition-colors ${pressed ? "border-volt ring-1 ring-volt/40" : "border-edge hover:border-volt/60"}`}>
      <span aria-hidden className="flex h-14 w-full flex-col gap-1 rounded-md border border-edge/60 bg-panel p-1.5">{children}</span>
      <span className={`block text-[11px] font-semibold ${pressed ? "text-volt" : "text-white"}`}>{label}</span>
    </button>
  );
}

/* ── the wizard ───────────────────────────────────────────────────────────────────────────── */

export interface StorefrontWizardProps {
  /** Published/live state — seeds the draft and is the baseline for dirty + draft-diff checks. */
  initial: WizardConfig;
  lang: AdminLang;
  /** Deployment mount path (BASE_PATH); plain <img src> strings are not auto-prefixed by Next. */
  basePath?: string;
  /** Server action that persists the wizard draft (the only write path besides reset). */
  onPublish: (formData: FormData) => Promise<void>;
  /** Server action that restores defaults — posts as a sibling form (forms cannot nest). */
  onReset: (formData: FormData) => Promise<void>;
}

export function StorefrontWizard({ initial, lang, basePath = "", onPublish, onReset }: StorefrontWizardProps) {
  /* ── draft state + history (undo/redo over an in-memory stack, cap 25) ─────────────────── */
  const [config, setConfig] = useState<WizardConfig>(initial);
  const [past, setPast] = useState<WizardConfig[]>([]);
  const [future, setFuture] = useState<WizardConfig[]>([]);

  function update(fn: (c: WizardConfig) => WizardConfig) {
    const next = fn(config);
    if (JSON.stringify(next) === JSON.stringify(config)) return;
    setPast((p) => [...p.slice(-(HISTORY_CAP - 1)), config]);
    setFuture([]);
    setConfig(next);
  }

  function undo() {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [...f, config]);
    setConfig(prev);
  }

  function redo() {
    if (future.length === 0) return;
    const next = future[future.length - 1];
    setFuture((f) => f.slice(0, -1));
    setPast((p) => [...p.slice(-(HISTORY_CAP - 1)), config]);
    setConfig(next);
  }

  /* ── stepper state: completed flags + how far the owner has advanced ───────────────────── */
  const [step, setStep] = useState(0);
  const [completed, setCompleted] = useState<boolean[]>([false, false, false, false, false]);
  const [furthest, setFurthest] = useState(0);

  function goTo(i: number) {
    if (i > furthest || i < 0 || i > 4) return; // only completed/current steps are clickable
    setStep(i);
  }
  function next(markCompleted: boolean) {
    if (markCompleted) setCompleted((c) => c.map((v, i) => (i === step ? true : v)));
    const target = Math.min(4, step + 1);
    setFurthest((f) => Math.max(f, target));
    setStep(target);
  }

  /* ── draft autosave + restore banner ───────────────────────────────────────────────────── */
  const [draftOffer, setDraftOffer] = useState<DraftBlob | null>(null);

  useEffect(() => {
    const stored = readDraft();
    if (stored && JSON.stringify(stored.config) !== JSON.stringify(initial)) setDraftOffer(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ config, completed, step } satisfies DraftBlob));
    } catch { /* storage full/blocked — autosave is best-effort */ }
  }, [config, completed, step]);

  function restoreDraft() {
    if (!draftOffer) return;
    setConfig(draftOffer.config);
    setCompleted(draftOffer.completed);
    setStep(draftOffer.step);
    setFurthest((f) => Math.max(f, draftOffer.step));
    setPast([]);
    setFuture([]);
    setDraftOffer(null);
  }

  function discardDraft() {
    try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* best-effort */ }
    setDraftOffer(null);
  }

  /* ── preview-only state (never persisted, never published) ─────────────────────────────── */
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [displayMode, setDisplayMode] = useState<"standard" | "marquee" | "customFx">("standard");
  const [replayKey, setReplayKey] = useState(0);
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const quiet = config.effects.motionOff || prefersReduced;

  /* ── step 1: theme selection with confirm modal when custom styling is active ──────────── */
  const [pendingTheme, setPendingTheme] = useState<string | null>(null);

  function hasCustomStyling(): boolean {
    if (config.colors.mode === "custom") return true;
    const fx = config.effects as unknown as Record<string, unknown>;
    const def = FX_DEFAULTS as unknown as Record<string, unknown>;
    return FX_FIELDS.some((f) => fx[f.effect] !== def[f.effect]);
  }

  function selectTheme(id: string) {
    if (id === config.themeId) return;
    if (hasCustomStyling()) setPendingTheme(id); // ask before clobbering custom colours/effects
    else update((c) => ({ ...c, themeId: id }));
  }

  function confirmApplyDefaults() {
    const id = pendingTheme!;
    update((c) => ({ ...c, themeId: id, colors: { mode: "preset", custom: { ...wizardDefaults().colors.custom } }, effects: { ...FX_DEFAULTS, motionOff: false } }));
    setPendingTheme(null);
  }

  function confirmKeepAssets() {
    // keep = swap ONLY the themeId; brand assets (uploads/logoWidth) and colours stay untouched.
    update((c) => ({ ...c, themeId: pendingTheme! }));
    setPendingTheme(null);
  }

  /* ── step 2: scroll to the branding section on the same page ───────────────────────────── */
  function scrollToBranding() {
    const el = document.getElementById("branding-section");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); // no-op when absent
  }

  /* ── step 3: custom colour hex text drafts (commit only on valid #rrggbb) ──────────────── */
  const [hexDrafts, setHexDrafts] = useState<Record<keyof CustomPalette, string>>({ ...config.colors.custom });
  useEffect(() => { setHexDrafts({ ...config.colors.custom }); }, [config.colors.custom]);

  function setCustomColor(key: keyof typeof hexDrafts, value: string) {
    setHexDrafts((d) => ({ ...d, [key]: value }));
    if (HEX_RE.test(value)) update((c) => ({ ...c, colors: { mode: "custom", custom: { ...c.colors.custom, [key]: value.toLowerCase() } } }));
  }

  const activeTheme = themeById(config.themeId) ?? themeById("classic")!;
  const palette = resolvePalette(config);
  // Honest WCAG guardrail chips (contract pairs): body/white-on-ink ≥ 4.5 and volt-on-ink ≥ 3.0.
  const bodyRatio = contrastRatio("#ffffff", palette.ink);
  const voltRatio = contrastRatio(palette.volt, "#0b0b0d");

  const dirty = JSON.stringify(config) !== JSON.stringify(initial);

  /* Value-label helpers for the summary drawer (reuse wizard/step vocabulary). */
  const headerLabel = (v: string) => t(lang, { split: "wiz.headerSplit", centered: "wiz.headerCentered", minimal: "wiz.headerMinimal" }[v] ?? "wiz.headerSplit");
  const gridLabel = (v: WizardConfig["layout"]["grid"]) => v === "editorial" ? t(lang, "wiz.editorial") : `${v} ${t(lang, "wiz.columns")}`;
  const containerLabel = (v: string) => t(lang, { compact: "wiz.compact", standard: "wiz.containerStandard", wide: "wiz.wide" }[v] ?? "wiz.compact");
  const radiusLabel = (v: string) => t(lang, { sharp: "wiz.sharp", rounded: "wiz.roundedCorners", pill: "wiz.pillRadius" }[v] ?? "wiz.sharp");
  const revealLabel = (v: string) => t(lang, { off: "wiz.revealNone", fade: "wiz.revealFadeSoft", "slide-in": "wiz.revealSlideUp" }[v] ?? "wiz.revealNone");
  const stateLabel = (on: boolean) => on ? t(lang, "wiz.stateOn") : t(lang, "fx.level.off");

  /* ── render ────────────────────────────────────────────────────────────────────────────── */
  return (
    <div className="space-y-4">
      {/* Scoped keyframes: marquee loop + entrance-reveal animations, with a CSS-layer guard that
          kills both under prefers-reduced-motion (second enforcement layer over the JS policy). */}
      <style>{`
        @keyframes wiz-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .wiz-marquee-track { animation: wiz-marquee 18s linear infinite; }
        @keyframes wiz-anim-fade { from { opacity: 0; } to { opacity: 1; } }
        .wiz-anim-fade { animation: wiz-anim-fade 600ms ease both; }
        @keyframes wiz-anim-slide { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        .wiz-anim-slide { animation: wiz-anim-slide 600ms ease both; }
        @media (prefers-reduced-motion: reduce) {
          .wiz-marquee-track, .wiz-anim-fade, .wiz-anim-slide { animation: none !important; }
        }
      `}</style>

      <p className="text-xs text-body/70">{t(lang, "wiz.intro")}</p>

      {/* draft-restore banner — only when a stored draft differs from the live state */}
      {draftOffer && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-volt/40 bg-volt/10 px-3 py-2" role="status">
          <span className="text-xs font-semibold text-volt">{t(lang, "wiz.draftFound")}</span>
          <span className="flex-1 text-[11px] text-body">{t(lang, "wiz.draftBody")}</span>
          <button type="button" onClick={restoreDraft} className="rounded-lg bg-volt-action px-3 py-1.5 text-xs font-semibold text-white">{t(lang, "wiz.draftRestore")}</button>
          <button type="button" onClick={discardDraft} className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body hover:text-white">{t(lang, "wiz.draftDiscard")}</button>
        </div>
      )}

      {/* top bar: undo / redo over the history stack + step counter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button type="button" onClick={undo} disabled={past.length === 0} aria-label={t(lang, "wiz.undo")}
            className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body transition-colors hover:border-volt/60 hover:text-white disabled:opacity-40">
            ↩ {t(lang, "wiz.undo")}
          </button>
          <button type="button" onClick={redo} disabled={future.length === 0} aria-label={t(lang, "wiz.redo")}
            className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body transition-colors hover:border-volt/60 hover:text-white disabled:opacity-40">
            ↪ {t(lang, "wiz.redo")}
          </button>
        </div>
        <span className="text-[11px] text-body/60">{step + 1} / 5</span>
      </div>

      {/* the ONE publish form — every draft value rides along as hidden inputs with exact keys */}
      <form action={onPublish} className="space-y-4">
        <input type="hidden" name="storefront_theme" value={config.themeId} />
        {FX_FIELDS.map((f) => (
          <input key={f.key} type="hidden" name={f.key} value={String(config.effects[f.effect])} />
        ))}
        <input type="hidden" name="fx_motion_off" value={config.effects.motionOff ? "on" : ""} />
        <input type="hidden" name="fx_showcase_hero" value={config.effects.showcaseHero ? "on" : ""} />
        <input type="hidden" name="colors_mode" value={config.colors.mode} />
        <input type="hidden" name="custom_ink" value={config.colors.custom.ink} />
        <input type="hidden" name="custom_panel" value={config.colors.custom.panel} />
        <input type="hidden" name="custom_edge" value={config.colors.custom.edge} />
        <input type="hidden" name="custom_volt" value={config.colors.custom.volt} />
        <input type="hidden" name="brand_logo_width" value={String(config.assets.logoWidth)} />
        <input type="hidden" name="layout_header" value={config.layout.header} />
        <input type="hidden" name="layout_grid" value={String(config.layout.grid)} />
        <input type="hidden" name="layout_mobile_cols" value={String(config.layout.mobileCols)} />
        <input type="hidden" name="layout_container" value={config.layout.container} />
        <input type="hidden" name="layout_radius" value={config.layout.radius} />

        {/* persistent progress stepper — only completed/current steps are clickable */}
        <ol className="flex flex-wrap gap-1.5">
          {STEP_KEYS.map((key, i) => (
            <li key={key}>
              <button type="button" onClick={() => goTo(i)} disabled={i > furthest} aria-current={step === i ? "step" : undefined}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${step === i ? "border-volt text-volt" : completed[i] || i < step ? "border-edge text-body hover:border-volt/60" : "border-edge/40 text-body/40"}`}>
                <span className="mr-1 font-mono">{i + 1}.</span>{t(lang, key)}
              </button>
            </li>
          ))}
        </ol>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
          {/* ── controls column (left on desktop) ── */}
          <div className="order-2 min-w-0 lg:order-1">
            {/* STEP 1 — base theme gallery */}
            {step === 0 && (
              <section className="space-y-3">
                <h3 className={`${labelCls} font-semibold`}>{t(lang, "wiz.step.theme")}<HelpHint text={t(lang, "wiz.help.theme")} /></h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {STOREFRONT_THEMES.map((th) => (
                    <button key={th.id} type="button" aria-pressed={config.themeId === th.id || (config.themeId === "" && th.isDefault)}
                      onClick={() => selectTheme(th.id)}
                      className={`space-y-1.5 rounded-xl border p-2 text-left transition-colors ${config.themeId === th.id || (config.themeId === "" && th.isDefault) ? "border-volt ring-1 ring-volt/40" : "border-edge hover:border-volt/60"}`}>
                      {/* mini swatch preview from the real palette: ink / panel / edge dots + action dot */}
                      <span aria-hidden className="flex items-center gap-1.5">
                        <span className="h-7 w-7 rounded-full border border-edge/70" style={{ background: th.palette.ink }} />
                        <span className="h-7 w-7 rounded-full border border-edge/70" style={{ background: th.palette.panel }} />
                        <span className="h-7 w-7 rounded-full border border-edge/70" style={{ background: th.palette.edge }} />
                        <span className="h-7 w-7 rounded-full border border-edge/70" style={{ background: th.palette.voltAction }} />
                      </span>
                      <span className="block text-xs font-semibold text-white">
                        {t(lang, th.labelKey)}
                        {th.isDefault && <span className="ml-1 rounded bg-volt/15 px-1 py-0.5 text-[9px] uppercase tracking-wide text-volt">{t(lang, "fx.theme.defaultBadge")}</span>}
                      </span>
                      <span className="block text-[10px] leading-snug text-body/70">{t(lang, th.descKey)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* STEP 2 — brand assets: logo width only (uploads live in the branding section) */}
            {step === 1 && (
              <section className="space-y-3">
                <h3 className={`${labelCls} font-semibold`}>{t(lang, "wiz.step.assets")}<HelpHint text={t(lang, "wiz.help.assets")} /></h3>
                <div>
                  <label htmlFor="wiz-logo-width" className={`${labelCls} mb-1 block`}>
                    {t(lang, "wiz.logoWidth")} — {config.assets.logoWidth} px
                    <HelpHint text={t(lang, "wiz.help.logoWidth")} />
                  </label>
                  <input id="wiz-logo-width" type="range" min={64} max={480} step={4} value={config.assets.logoWidth}
                    onChange={(e) => update((c) => ({ ...c, assets: { logoWidth: Number(e.target.value) } }))} className="w-full accent-volt" />
                  <p className="mt-1 text-[10px] text-body/60">{t(lang, "wiz.replaceHint")}</p>
                </div>
                <ul className="space-y-1 text-[11px] text-body/80">
                  <li>• {t(lang, "wiz.noteLogo")}</li>
                  <li>• {t(lang, "wiz.noteFavicon")}</li>
                  <li>• {t(lang, "wiz.noteBanner")}</li>
                </ul>
                <button type="button" onClick={scrollToBranding}
                  className="rounded-lg border border-volt/60 px-3 py-1.5 text-xs font-semibold text-volt transition-colors hover:bg-volt/10">
                  {t(lang, "wiz.manageUploads")}
                </button>
              </section>
            )}

            {/* STEP 3 — color theme: curated palettes vs custom colors */}
            {step === 2 && (
              <section className="space-y-3">
                <h3 className={`${labelCls} font-semibold`}>{t(lang, "wiz.step.colors")}<HelpHint text={t(lang, "wiz.help.colors")} /></h3>
                <div className="flex gap-1.5" role="tablist" aria-label={t(lang, "wiz.step.colors")}>
                  {([["preset", "wiz.tabCurated"], ["custom", "wiz.tabCustom"]] as const).map(([mode, labelKey]) => (
                    <button key={mode} type="button" role="tab" aria-selected={config.colors.mode === mode}
                      onClick={() => update((c) => ({ ...c, colors: { ...c.colors, mode } }))}
                      className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${config.colors.mode === mode ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
                      {t(lang, labelKey)}
                    </button>
                  ))}
                </div>

                {config.colors.mode === "preset" ? (
                  <div className="flex flex-wrap gap-2">
                    {STOREFRONT_THEMES.map((th) => (
                      <button key={th.id} type="button" aria-pressed={config.themeId === th.id || (config.themeId === "" && th.isDefault)}
                        onClick={() => selectTheme(th.id)}
                        title={t(lang, th.labelKey)}
                        className={`flex items-center gap-1 rounded-full border px-2 py-1 transition-colors ${config.themeId === th.id || (config.themeId === "" && th.isDefault) ? "border-volt" : "border-edge hover:border-volt/60"}`}>
                        <span aria-hidden className="flex -space-x-1.5">
                          {([th.palette.ink, th.palette.panel, th.palette.edge, th.palette.volt] as const).map((hex) => (
                            <span key={hex} className="h-5 w-5 rounded-full border border-panel" style={{ background: hex }} />
                          ))}
                        </span>
                        <span className="text-[11px] text-white">{t(lang, th.labelKey)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {([["ink", "wiz.colorInk"], ["panel", "wiz.colorPanel"], ["edge", "wiz.colorEdge"], ["volt", "wiz.colorVolt"]] as const).map(([key, labelKey]) => (
                        <div key={key} className="flex items-center gap-2 rounded-lg border border-edge px-2.5 py-2">
                          <input type="color" aria-label={t(lang, labelKey)} value={HEX_RE.test(config.colors.custom[key]) ? config.colors.custom[key] : "#000000"}
                            onChange={(e) => setCustomColor(key, e.target.value)}
                            className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                          <div className="min-w-0 flex-1">
                            <span className={`${labelCls} block`}>{t(lang, labelKey)}</span>
                            <input type="text" inputMode="text" spellCheck={false} value={hexDrafts[key]} aria-label={`${t(lang, labelKey)} — hex`}
                              onChange={(e) => setCustomColor(key, e.target.value.trim())}
                              className="mt-0.5 w-full rounded-md border border-edge bg-panel px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-volt" />
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-body/60">{t(lang, "wiz.customNote")}</p>
                  </>
                )}

                {/* WCAG guardrail chips for the effective palette */}
                <div className="space-y-1 rounded-lg border border-edge/60 p-3">
                  <p className={`${labelCls}`}>{t(lang, "wiz.contrastTitle")}</p>
                  {([[t(lang, "wiz.chipBodyInk"), bodyRatio, 4.5], [t(lang, "wiz.chipVoltInk"), voltRatio, 3.0]] as const).map(([pairLabel, ratio, min]) => (
                    <div key={pairLabel} className="flex items-center gap-2 text-[11px]">
                      <span className="text-body">{pairLabel}</span>
                      <span className="font-mono text-white">{Number.isFinite(ratio) ? `${ratio.toFixed(2)}:1` : "—"}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${Number.isFinite(ratio) && ratio >= min ? "bg-volt/15 text-volt" : "bg-red-500/15 text-red-300"}`}>
                        {Number.isFinite(ratio) && ratio >= min ? t(lang, "wiz.chipPass") : t(lang, "wiz.chipWarn")}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* STEP 4 — motion & effects */}
            {step === 3 && (
              <section className="space-y-4">
                <h3 className={`${labelCls} font-semibold`}>{t(lang, "wiz.step.motion")}<HelpHint text={t(lang, "wiz.help.motion")} /></h3>

                <Segmented legend={t(lang, "wiz.revealSegment")} hintKey="wiz.help.reveal" lang={lang}
                  values={[{ value: "off", labelKey: "wiz.revealNone" }, { value: "fade", labelKey: "wiz.revealFadeSoft" }, { value: "slide-in", labelKey: "wiz.revealSlideUp" }]}
                  current={config.effects.reveal}
                  onSelect={(v) => update((c) => ({ ...c, effects: { ...c.effects, reveal: v as typeof c.effects.reveal } }))} />
                <button type="button" onClick={() => setReplayKey((k) => k + 1)}
                  className="rounded-lg border border-volt/60 px-3 py-1.5 text-xs font-semibold text-volt transition-colors hover:bg-volt/10">
                  ▶ {t(lang, "wiz.replay")}
                </button>

                <Segmented legend={t(lang, "wiz.itemDisplay")} lang={lang}
                  values={[{ value: "standard", labelKey: "wiz.displayStandard" }, { value: "marquee", labelKey: "wiz.displayMarquee" }, { value: "customFx", labelKey: "wiz.displayCustom" }]}
                  current={displayMode}
                  onSelect={(v) => setDisplayMode(v as typeof displayMode)} />
                <p className="text-[10px] text-body/60">{t(lang, "wiz.displayNote")}</p>

                <Segmented legend={t(lang, "wiz.ambientSegment")} lang={lang}
                  values={[{ value: "off", labelKey: "fx.level.off" }, { value: "subtle", labelKey: "fx.level.subtle" }, { value: "noticeable", labelKey: "fx.level.noticeable" }]}
                  current={config.effects.ambient}
                  onSelect={(v) => update((c) => ({ ...c, effects: { ...c.effects, ambient: v as typeof c.effects.ambient } }))} />

                <Segmented legend={t(lang, "wiz.parallaxSegment")} lang={lang}
                  values={[{ value: "off", labelKey: "fx.level.off" }, { value: "subtle", labelKey: "fx.level.subtle" }, { value: "noticeable", labelKey: "fx.level.noticeable" }]}
                  current={config.effects.parallax}
                  onSelect={(v) => update((c) => ({ ...c, effects: { ...c.effects, parallax: v as typeof c.effects.parallax } }))} />

                <Segmented legend={t(lang, "wiz.cardSegment")} lang={lang}
                  values={[{ value: "off", labelKey: "fx.level.off" }, { value: "restrained", labelKey: "fx.card.restrained" }, { value: "lively", labelKey: "fx.card.lively" }]}
                  current={config.effects.cardFeedback}
                  onSelect={(v) => update((c) => ({ ...c, effects: { ...c.effects, cardFeedback: v as typeof c.effects.cardFeedback } }))} />

                <div className="space-y-2 rounded-lg border border-edge/60 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-body">
                    <input type="checkbox" checked={config.effects.motionOff} className="h-4 w-4 accent-volt"
                      onChange={(e) => update((c) => ({ ...c, effects: { ...c.effects, motionOff: e.target.checked } }))} />
                    {t(lang, "fx.motionLabel")}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-body">
                    <input type="checkbox" checked={config.effects.showcaseHero} className="h-4 w-4 accent-volt"
                      onChange={(e) => update((c) => ({ ...c, effects: { ...c.effects, showcaseHero: e.target.checked } }))} />
                    {t(lang, "fx.heroLabel")}
                  </label>
                  <p className="text-[10px] text-body/60">{t(lang, "wiz.motionOffNote")}</p>
                </div>
              </section>
            )}

            {/* STEP 5 — layout wireframes */}
            {step === 4 && (
              <section className="space-y-4">
                <h3 className={`${labelCls} font-semibold`}>{t(lang, "wiz.step.layout")}<HelpHint text={t(lang, "wiz.help.layout")} /></h3>

                <fieldset>
                  <legend className={`${labelCls} mb-1`}>{t(lang, "wiz.headerLabel")}</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {LAYOUT_HEADER_VALUES.map((v) => (
                      <WireCard key={v} pressed={config.layout.header === v} label={headerLabel(v)} onSelect={() => update((c) => ({ ...c, layout: { ...c.layout, header: v } }))}>
                        {v === "split" && (<><span className="h-2 w-full rounded-sm bg-volt/40" /><span className="mt-auto flex justify-between"><span className="h-1.5 w-6 rounded-sm bg-body/40" /><span className="h-1.5 w-8 rounded-sm bg-body/40" /></span></>)}
                        {v === "centered" && (<><span className="mx-auto h-2 w-10 rounded-sm bg-volt/40" /><span className="mx-auto mt-auto h-1.5 w-16 rounded-sm bg-body/40" /></>)}
                        {v === "minimal" && (<span className="mt-auto h-1.5 w-full rounded-sm bg-body/40" />)}
                      </WireCard>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className={`${labelCls} mb-1`}>{t(lang, "wiz.gridLabel")}</legend>
                  <div className="grid gap-2 sm:grid-cols-4">
                    {([2, 3, 4] as const).map((n) => (
                      <WireCard key={n} pressed={config.layout.grid === n} label={`${n} ${t(lang, "wiz.columns")}`} onSelect={() => update((c) => ({ ...c, layout: { ...c.layout, grid: n } }))}>
                        <span className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                          {Array.from({ length: n * 2 }, (_, i) => <span key={i} className="rounded-sm bg-body/30" />)}
                        </span>
                      </WireCard>
                    ))}
                    <WireCard pressed={config.layout.grid === "editorial"} label={t(lang, "wiz.editorial")} onSelect={() => update((c) => ({ ...c, layout: { ...c.layout, grid: "editorial" } }))}>
                      <span className="grid flex-1 grid-cols-3 gap-1">
                        <span className="row-span-2 rounded-sm bg-volt/40" />
                        {Array.from({ length: 4 }, (_, i) => <span key={i} className="rounded-sm bg-body/30" />)}
                      </span>
                    </WireCard>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className={`${labelCls}`}>{t(lang, "wiz.mobileColsLabel")}</span>
                    {([1, 2] as const).map((n) => (
                      <button key={n} type="button" aria-pressed={config.layout.mobileCols === n} onClick={() => update((c) => ({ ...c, layout: { ...c.layout, mobileCols: n } }))}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${config.layout.mobileCols === n ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
                        {n} ×
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className={`${labelCls} mb-1`}>{t(lang, "wiz.containerLabel")}</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {LAYOUT_CONTAINER_VALUES.map((v) => (
                      <WireCard key={v} pressed={config.layout.container === v} label={containerLabel(v)} onSelect={() => update((c) => ({ ...c, layout: { ...c.layout, container: v } }))}>
                        <span className="mx-auto h-full flex items-center" style={{ width: { compact: "55%", standard: "75%", wide: "95%" }[v] }}>
                          <span className="w-full space-y-1"><span className="block h-2 rounded-sm bg-volt/40" /><span className="block h-1.5 rounded-sm bg-body/30" /></span>
                        </span>
                      </WireCard>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className={`${labelCls} mb-1`}>{t(lang, "wiz.radiusLabel")}</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {LAYOUT_RADIUS_VALUES.map((v) => (
                      <WireCard key={v} pressed={config.layout.radius === v} label={radiusLabel(v)} onSelect={() => update((c) => ({ ...c, layout: { ...c.layout, radius: v } }))}>
                        <span className="mx-auto h-8 w-12 border border-body/50" style={{ borderRadius: { sharp: "0", rounded: "8px", pill: "9999px" }[v] }} />
                      </WireCard>
                    ))}
                  </div>
                </fieldset>
              </section>
            )}

            {/* summary review drawer — compact list of every step's chosen values */}
            <details className="rounded-xl border border-edge bg-panel/40 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-body hover:text-white">{t(lang, "wiz.summaryTitle")}</summary>
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
                {([
                  [t(lang, "wiz.step.theme"), t(lang, activeTheme.labelKey)],
                  [t(lang, "wiz.step.assets"), `${config.assets.logoWidth} px`],
                  [t(lang, "wiz.step.colors"), config.colors.mode === "preset"
                    ? t(lang, activeTheme.labelKey)
                    : `${config.colors.custom.ink} · ${config.colors.custom.panel} · ${config.colors.custom.edge} · ${config.colors.custom.volt}`],
                  [t(lang, "wiz.revealSegment"), revealLabel(config.effects.reveal)],
                  [t(lang, "wiz.ambientSegment"), t(lang, { off: "fx.level.off", subtle: "fx.level.subtle", noticeable: "fx.level.noticeable" }[config.effects.ambient] ?? "fx.level.off")],
                  [t(lang, "wiz.parallaxSegment"), t(lang, { off: "fx.level.off", subtle: "fx.level.subtle", noticeable: "fx.level.noticeable" }[config.effects.parallax] ?? "fx.level.off")],
                  [t(lang, "wiz.cardSegment"), config.effects.cardFeedback === "off" ? t(lang, "fx.level.off") : config.effects.cardFeedback === "restrained" ? t(lang, "fx.card.restrained") : t(lang, "fx.card.lively")],
                  [t(lang, "fx.motionLabel"), stateLabel(config.effects.motionOff)],
                  [t(lang, "fx.heroLabel"), stateLabel(config.effects.showcaseHero)],
                  [t(lang, "wiz.headerLabel"), headerLabel(config.layout.header)],
                  [t(lang, "wiz.gridLabel"), gridLabel(config.layout.grid)],
                  [t(lang, "wiz.mobileColsLabel"), `${config.layout.mobileCols} ${t(lang, "wiz.columns")}`],
                  [t(lang, "wiz.containerLabel"), containerLabel(config.layout.container)],
                  [t(lang, "wiz.radiusLabel"), radiusLabel(config.layout.radius)],
                ] as const).map(([k, v]) => (
                  <div key={k} className="flex gap-1.5">
                    <dt className="text-body/60">{k}</dt>
                    <dd className="min-w-0 flex-1 truncate text-white" title={v}>{v}</dd>
                  </div>
                ))}
              </dl>
            </details>

            {/* step navigation + publish bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="button" onClick={() => goTo(step - 1)} disabled={step === 0}
                className="rounded-lg border border-edge px-3 py-2 text-xs text-body transition-colors hover:border-volt/60 hover:text-white disabled:opacity-40">
                ← {t(lang, "wiz.back")}
              </button>
              {step < 4 && (
                <>
                  <Button type="button" onClick={() => next(true)} className="flex-1">{t(lang, "wiz.next")}</Button>
                  <button type="button" onClick={() => next(false)}
                    className="rounded-lg border border-edge px-3 py-2 text-xs text-body hover:border-volt/60 hover:text-white">
                    {t(lang, "wiz.skip")}
                  </button>
                </>
              )}
              <div className="ml-auto flex items-center gap-2">
                {dirty && <span className="text-[10px] text-volt">{t(lang, "wiz.unsaved")}</span>}
                <Button type="submit">{t(lang, "wiz.publish")}</Button>
              </div>
            </div>
          </div>

          {/* ── preview column: above controls on mobile, sticky right column on desktop ── */}
          <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-4 lg:self-start">
            <p className={`${labelCls} mb-1`}>{t(lang, "wiz.previewLabel")}</p>
            <div className="mb-1.5 flex gap-1.5" role="group" aria-label={t(lang, "fx.deviceGroup")}>
              {(["desktop", "mobile"] as const).map((d) => (
                <button key={d} type="button" onClick={() => setDevice(d)} aria-pressed={device === d}
                  className={`rounded-lg border px-3 py-1 text-[11px] transition-colors ${device === d ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
                  {d === "desktop" ? t(lang, "fx.device.desktop") : t(lang, "fx.device.mobile")}
                </button>
              ))}
            </div>
            <div className={`relative overflow-hidden rounded-xl border border-edge bg-ink h-[520px] ${device === "mobile" ? "mx-auto w-[390px] max-w-full" : "w-full"}`}>
              <WizardPreview config={config} lang={lang} basePath={basePath} device={device} displayMode={displayMode} replayKey={replayKey} quiet={quiet} />
            </div>
            {quiet && <p className="mt-1 text-[10px] text-body/60">{t(lang, "fx.quietNote")}</p>}
          </div>
        </div>
      </form>

      {/* reset-to-defaults — sibling form (forms cannot nest); storefront_theme="" clears the bridge */}
      <form action={onReset} className="flex items-center gap-2 border-t border-edge pt-3">
        <input type="hidden" name="storefront_theme" value="" />
        <Button type="submit" variant="danger">{t(lang, "wiz.reset")}</Button>
        {dirty && <span className="text-[10px] text-body/60">{t(lang, "wiz.unsaved")}</span>}
      </form>

      {/* confirm modal — theme switch while custom colors/effects are active */}
      {pendingTheme !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t(lang, "wiz.confirmTitle")}>
          <div className="w-full max-w-md space-y-3 rounded-xl border border-edge bg-card p-4">
            <p className="text-sm font-semibold text-white">{t(lang, "wiz.confirmTitle")}</p>
            <p className="text-xs leading-snug text-body">{t(lang, "wiz.confirmBody")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPendingTheme(null)} className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body hover:text-white">✕</button>
              <button type="button" onClick={confirmKeepAssets} className="rounded-lg border border-volt/60 px-3 py-1.5 text-xs font-semibold text-volt hover:bg-volt/10">{t(lang, "wiz.confirmKeep")}</button>
              <Button type="button" onClick={confirmApplyDefaults}>{t(lang, "wiz.confirmDefaults")}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
