"use client";
/**
 * Issue #24 §1 — shared UI primitives (Button, Badge, Dialog, EmptyState,
 * Alert, PageHeader). Single source of truth for reusable admin components;
 * styling tokens live in app/globals.css (@theme) and the string primitives
 * (inputCls/labelCls/cardCls) in lib/ui.ts.
 *
 * Contract for migrating pages: import primitives from here, string
 * constants from "@/lib/ui". Never re-declare local class strings — the
 * drift guard in scripts/test-design-tokens.mjs enforces this (its PENDING
 * list shrinks as files migrate; remove your file from that list when done).
 */
import { useEffect } from "react";
import { cardCls } from "@/lib/ui";

/* ── Button ─────────────────────────────────────────────────────────────── */

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-volt-action text-white hover:bg-volt-dim glow-volt",
  secondary: "border border-edge bg-panel text-on-ink hover:border-volt/60",
  danger: "border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20",
  ghost: "text-body hover:text-on-ink hover:bg-panel",
};

/** Min height 44px (min-h-11) so every button meets the touch-target guideline. */
export function Button({
  variant = "primary",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${buttonVariants[variant]} ${className}`}
      {...rest}
    />
  );
}

/* ── Badge ───────────────────────────────────────────────────────────────── */

export type BadgeTone = "neutral" | "info" | "ok" | "warn" | "danger";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-panel text-body border-edge",
  info: "bg-volt/15 text-volt border-volt/30",
  ok: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  warn: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  danger: "bg-red-500/15 text-red-300 border-red-500/30",
};

/** Status pill. Replaces the three divergent ad-hoc badge implementations
 * (bikes statusCls(), inkoop STATUS_COLOR map, public BikeParts.StatusBadge). */
export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${badgeTones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ── EmptyState ──────────────────────────────────────────────────────────── */

/** Dashed-border empty panel — replaces the four hand-rolled variants. */
export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-edge p-8 text-center space-y-3">
      <p className="font-display text-lg font-semibold text-on-ink">{title}</p>
      {hint ? <p className="text-sm text-body mx-auto max-w-prose">{hint}</p> : null}
      {action}
    </div>
  );
}

/* ── Alert ───────────────────────────────────────────────────────────────── */

export type AlertTone = "info" | "warn" | "error";

const alertTones: Record<AlertTone, string> = {
  info: "border-volt/40 bg-volt/10 text-volt",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  error: "border-red-500/40 bg-red-500/10 text-red-300",
};

/** Inline banner for form/server errors. role=alert for errors, status otherwise. */
export function Alert({
  tone = "info",
  className = "",
  children,
}: {
  tone?: AlertTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${alertTones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

/* ── PageHeader ──────────────────────────────────────────────────────────── */

/** Consistent page title row: display font, optional context line, optional action slot. */
export function PageHeader({
  title,
  context,
  action,
}: {
  title: string;
  context?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-on-ink">{title}</h1>
        {context ? <p className="mt-1 text-sm text-body">{context}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

/* ── Dialog ──────────────────────────────────────────────────────────────── */

/** Accessible modal: Escape closes, backdrop click closes, aria-modal labelled
 * by its title. Used to replace native window.confirm() flows (ConfirmForm). */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full max-w-lg animate-rise ${cardCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-on-ink">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Sluiten"
            className="min-h-11 min-w-11 rounded-lg text-body transition-colors hover:text-on-ink"
          >
            ✕
          </button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}