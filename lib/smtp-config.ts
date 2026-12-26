/**
 * SMTP settings storage (Admin ▸ Nieuwsbrief ▸ Nieuwsbrief-e-mail). Lives OUTSIDE the
 * "use server" actions file: only async functions may be exported from a use-server
 * module, and this reader is sync + imported by both the page and the actions.
 */
import { getSetting, setSetting } from "./db";
import type { SmtpConfig } from "./mailer";

export const SMTP_KEY = "smtp";

/** Read the stored SMTP config; corrupt/missing ⇒ empty object (never throws). */
export function readSmtpConfig(): SmtpConfig {
  try { return JSON.parse(getSetting(SMTP_KEY) ?? "{}") as SmtpConfig; } catch { return {}; }
}

export function writeSmtpConfig(cfg: SmtpConfig): void {
  setSetting(SMTP_KEY, JSON.stringify(cfg));
}