/**
 * Outbound email for the newsletter (owner request 2026-12-26).
 *
 * Transport is raw node:net / node:tls — no new dependency, so the repo stays zero-dep
 * outside Next.js. The protocol core `sendPinned()` is transport-injected and fully unit
 * testable; `gmailSend()` is a thin convenience wrapper for smtp.gmail.com:465 (SSL).
 *
 * Credentials come from the settings row `smtp` { host, port, user, pass, from } saved in
 * Admin ▸ Settings ▸ Nieuwsbrief-e-mail. The app password is stored plaintext on purpose:
 * it is a revocable Google app password (https://myaccount.google.com/apppasswords), never
 * the account password, and the data dir is server-private (see docs/GMAIL_NIEUWSBRIEF.md).
 */
import net from "node:net";
import tls from "node:tls";

export interface SmtpConfig { host?: string; port?: number; user?: string; pass?: string; from?: string }

export const isMailConfigured = (cfg: SmtpConfig): boolean =>
  Boolean(cfg?.host && cfg?.port && cfg?.user && cfg?.pass);

/** Minimal RFC-5322-ish header escaping: strip CR/LF (header injection), encode name. */
const headerValue = (v: string): string => String(v).replace(/[\r\n]+/g, " ").trim();
const b64 = (s: string): string => Buffer.from(String(s), "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");

export interface SendOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Protocol core: pure SMTP framing over an injected connector; throws on bad replies. */
async function protocol(
  cfg: SmtpConfig,
  mail: SendOptions,
  connect: (host: string, port: number) => { writable: boolean } & NodeJS.EventEmitter,
  timeoutMs = 15000,
): Promise<void> {
  const host = String(cfg.host);
  const port = Number(cfg.port);
  const useStartTls = port === 587;

  let sock = connect(host, port) as net.Socket | tls.TLSSocket;
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => { sock.destroy(); rej(new Error(`SMTP ${host}:${port} timeout`)); }, timeoutMs);
    sock.once("error", (e) => { clearTimeout(t); rej(e); });
    sock.once("connect", () => { clearTimeout(t); res(); });
  });

  const readReply = (): Promise<{ code: number; lines: string[] }> => new Promise((res, rej) => {
    let buf = "";
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      // A reply is complete when a line starts with "NNN " (last line of the reply).
      const lines = buf.split("\r\n").filter(Boolean);
      if (lines.length && /^\d{3} /.test(lines[lines.length - 1] ?? "")) {
        cleanup();
        res({ code: Number(lines[lines.length - 1].slice(0, 3)), lines });
      } else if (/^\d{3}-/.test(buf) === false && buf.length > 8192) {
        cleanup(); rej(new Error(`SMTP reply too long: ${buf.slice(0, 200)}`));
      }
    };
    const onErr = (e: Error) => { cleanup(); rej(e); };
    const timer = setTimeout(() => { cleanup(); rej(new Error("SMTP reply timeout")); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); sock.off("data", onData); sock.off("error", onErr); };
    sock.on("data", onData); sock.once("error", onErr);
  });
  const cmd = (line: string) => new Promise<void>((res, rej) => {
    sock.write(line + "\r\n", (err) => (err ? rej(err) : res()));
  });

  await readReply(); // greeting 220
  await cmd(`EHLO basestack`);
  let greet = await readReply();
  if (greet.code !== 250) throw new Error(`EHLO failed: ${greet.lines.join(" ")}`);
  const offersStartTls = greet.lines.some((l) => /STARTTLS/i.test(l));

  if (useStartTls && offersStartTls) {
    await cmd("STARTTLS");
    const r = await readReply();
    if (r.code !== 220) throw new Error(`STARTTLS failed: ${r.lines.join(" ")}`);
    sock = tls.connect({ host, port, socket: sock as net.Socket, servername: host });
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("STARTTLS handshake timeout")), timeoutMs);
      sock.once("secureConnect", () => { clearTimeout(t); res(); });
      sock.once("error", (e) => { clearTimeout(t); rej(e); });
    });
    await cmd("EHLO basestack");
    greet = await readReply();
    if (greet.code !== 250) throw new Error(`EHLO after STARTTLS failed`);
  }

  await cmd("AUTH LOGIN");
  let r = await readReply();
  if (r.code !== 334) throw new Error(`AUTH LOGIN rejected: ${r.lines.join(" ")}`);
  await cmd(b64(cfg.user ?? ""));
  r = await readReply();
  if (r.code !== 334) throw new Error(`SMTP AUTH user rejected: ${r.lines.join(" ")}`);
  await cmd(b64(cfg.pass ?? ""));
  r = await readReply();
  if (r.code !== 235) throw new Error(
    "AUTH failed — for Gmail use an app password from https://myaccount.google.com/apppasswords" +
    ` (${r.lines.join(" ")})`
  );

  const fromAddr = (cfg.from ?? cfg.user ?? "").replace(/^.*<|.*>$/g, "").trim() || cfg.user || "";
  await cmd(`MAIL FROM:<${fromAddr}>`);
  r = await readReply();
  if (r.code !== 250) throw new Error(`MAIL FROM rejected: ${r.lines.join(" ")}`);
  await cmd(`RCPT TO:<${mail.to}>`);
  r = await readReply();
  if (r.code !== 250 && r.code !== 251) throw new Error(`RCPT TO rejected for ${mail.to}: ${r.lines.join(" ")}`);

  await cmd("DATA");
  r = await readReply();
  if (r.code !== 354) throw new Error(`DATA not accepted: ${r.lines.join(" ")}`);
  const headerLines = [
    `From: ${headerValue(cfg.from ? `${cfg.from} <${fromAddr}>` : fromAddr)}`,
    `To: <${mail.to}>`,
    `Subject: ${b64(mail.subject)}`,
    "MIME-Version: 1.0",
    mail.html
      ? 'Content-Type: text/html; charset=UTF-8'
      : "Content-Type: text/plain; charset=UTF-8",
    "",
  ];
  // The body travels as raw UTF-8 lines (Content-Type already declares charset=UTF-8), so
  // RFC 5321 §4.5.2 dot-stuffing is live: every line starting with "." gets a second "."
  // prepended, while the terminating lone "." line stays unescaped. The previous build
  // base64-encoded the body AND its blanket /\r\n\./ escaping also doubled the terminator
  // itself, so DATA never completed and every send hung until timeout.
  const bodyLines = String(mail.html ?? mail.text).split(/\r\n|\r|\n/);
  const payload = [...headerLines, ...bodyLines]
    .map((l) => (l.startsWith(".") ? "." + l : l))
    .join("\r\n") + "\r\n."; // cmd() appends the final CRLF, completing the "." terminator
  await cmd(payload);
  r = await readReply();
  if (r.code !== 250) throw new Error(`message rejected: ${r.lines.join(" ")}`);
  await cmd("QUIT").catch(() => {});
  sock.end();
}

/**
 * sendPinned = protocol + guaranteed socket cleanup: any failure destroys the connection
 * instead of leaving a half-open SMTP session (and, in tests, keeping the event loop alive).
 * `connect()` returns the socket-like object (net or tls); everything else is pure framing.
 * Flow: EHLO → (STARTTLS when port 587 offered) → AUTH LOGIN → MAIL FROM → RCPT TO → DATA → QUIT.
 */
export async function sendPinned(
  cfg: SmtpConfig, mail: SendOptions,
  connect: (host: string, port: number) => { writable: boolean } & NodeJS.EventEmitter,
  timeoutMs = 15000,
): Promise<void> {
  let sockRef: unknown = null; // the live socket, for guaranteed cleanup on failure
  const tracked = (host: string, port: number) => {
    const s = connect(host, port);
    sockRef = s;
    return s;
  };
  try {
    await protocol(cfg, mail, tracked, timeoutMs);
  } catch (e) {
    const maybeDestroy = sockRef as { destroy?: unknown } | null;
    if (maybeDestroy && typeof maybeDestroy.destroy === "function") {
      try { (maybeDestroy as { destroy(): void }).destroy(); } catch {}
    }
    throw e;
  }
}

/** Gmail-flavoured send over node:tls (implicit SSL on 465 — the Google recommendation). */
export function gmailSend(cfg: SmtpConfig, mail: SendOptions): Promise<void> {
  return sendPinned({ ...cfg, port: cfg.port || 465 }, mail, (host, port) =>
    tls.connect({ host, port, servername: host }) as unknown as { writable: boolean } & NodeJS.EventEmitter);
}