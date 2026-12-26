"use server";

/**
 * Server actions for Admin ▸ Nieuwsbrief (owner request 2026-12-26).
 *
 * Gate: every action re-checks requirePerm("settings") server-side — the UI only hides,
 * it never decides security (issue #30 convention). Results come back as redirect query
 * params so the page renders them through t(lang) — no hardcoded strings cross languages.
 */
import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { listNewsletterSubscribers, deleteNewsletterSubscriber } from "@/lib/db";
import { isMailConfigured, gmailSend } from "@/lib/mailer";
import { readSmtpConfig, writeSmtpConfig } from "@/lib/smtp-config";
import { unsubscribeUrl, normalizeNewsletterEmail } from "@/lib/unsubscribe";
import { absPath } from "@/lib/absPath";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Redirect back to the newsbrief page; accepts "?x=1" or "&x=1" style fragments. */
const back = (q: string): Promise<never> => {
  const query = q.startsWith("&") ? `?${q.slice(1)}` : q;
  return redirect(absPath(`/admin/nieuwsbrief${query}`));
};

export async function saveSmtpAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const host = String(formData.get("host") ?? "").trim();
  const port = Number(String(formData.get("port") ?? "").trim());
  const user = normalizeNewsletterEmail(String(formData.get("user") ?? ""));
  const pass = String(formData.get("pass") ?? "");
  const from = String(formData.get("from") ?? "").trim().slice(0, 120);
  if (!host || !port || !user || !pass) return back("&err=smtp.incomplete");
  if (!/^[a-z0-9.-]+$/i.test(host)) return back("&err=smtp.invalidHost");
  if (!(port >= 1 && port <= 65535)) return back("&err=smtp.badPort");
  writeSmtpConfig({ host, port, user, pass, from });
  return back("?smtp=1");
}

export async function sendTestMailAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const to = normalizeNewsletterEmail(String(formData.get("testTo") ?? ""));
  if (!EMAIL_RE.test(to)) return back("&err=smtp.badTestAddress");
  const cfg = readSmtpConfig();
  if (!isMailConfigured(cfg)) return back("&err=" + encodeURIComponent("nb.mailNotConfigured"));
  try {
    await gmailSend({ ...cfg, from: cfg.from || "Basestack" }, {
      to,
      subject: "Nieuwsbrief — test",
      text: "Dit is een testmail van Basestack. Als je dit ontvangt, is je SMTP-configuratie correct.",
    });
  } catch (e) {
    return back("&err=" + encodeURIComponent(e instanceof Error ? e.message : "SMTP error"));
  }
  return back("?test=1");
}

export async function sendBroadcastAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const subject = String(formData.get("subject") ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  if (!subject || !body) return back("&err=nb.incompleteMessage");
  if (body.length > 20000) return back("&err=nb.bodyTooLong");
  const cfg = readSmtpConfig();
  if (!isMailConfigured(cfg)) return back("&err=" + encodeURIComponent("nb.mailNotConfigured"));
  const subs = listNewsletterSubscribers();
  if (subs.length === 0) return back("&err=" + encodeURIComponent("nb.noSubscribers"));

  let sent = 0;
  let firstError = "";
  for (const s of subs) {
    const text = `${body}\n\n—\n${unsubscribeUrl(s.email)}`;
    try {
      await gmailSend({ ...cfg, from: cfg.from || "Basestack" }, { to: s.email, subject, text });
      sent += 1;
    } catch (e) {
      if (!firstError) firstError = e instanceof Error ? e.message : "SMTP error";
    }
  }
  const q = new URLSearchParams({ sent: String(sent), failed: String(subs.length - sent) });
  if (firstError) q.set("err", firstError);
  return redirect(absPath(`/admin/nieuwsbrief?${q.toString()}`));
}

export async function deleteSubscriberAction(formData: FormData): Promise<void> {
  await requirePerm("settings");
  const id = Number(formData.get("id"));
  if (Number.isInteger(id) && id > 0) deleteNewsletterSubscriber(id);
  return back("?deleted=1");
}