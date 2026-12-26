// Regression suite for the newsletter feature (owner request 2026-12-26):
// signed unsubscribe tokens (lib/unsubscribe.ts), subscriber CRUD/search (lib/db.ts
// newsletter additions) and the raw-SMTP mailer core (lib/mailer.ts::sendPinned).
//
// Hermetic by design — safe standalone AND under scripts/run-regressions.mjs:
//   • own throwaway SQLite via BASESTACK_DB_FILE (Issue #68 mechanism) → data/*.db never touched;
//   • SESSION_SECRET pinned before import so lib/auth's loadSecret() never writes data/.secret;
//   • BASE_PATH pinned before import so absPath wiring is asserted deterministically;
//   • the mailer is driven against a fake SMTP server (net.createServer, canned replies) on
//     127.0.0.1:<ephemeral port> — no network, no real credentials.
//
// TS loading: lib/auth.ts (pulled in by lib/unsubscribe.ts) has extensionless ".ts" imports
// that native type-stripping cannot resolve, so scripts/ts-hook.mjs is ALWAYS registered
// (in-process via register(), which works on every node build — no re-exec needed), plus a
// virtual-module stub for the Next-only "server-only"/"next/headers"/"next/navigation",
// mirroring scripts/test-upload-hardening.mjs.
//
// Covered:
//   A. tokens: normalization (trim+lowercase), determinism, round-trip verify,
//      forgery rejection (wrong email / tampered / truncated / empty / same-length-wrong),
//      unsubscribeUrl shape + BASE_PATH-awareness + e/t query round-trip through verify()
//   B. db: add/dedupe-false/count, list shape + NOCASE ordering, case-insensitive partial
//      search, LIKE metacharacter escaping (% and _ are literal — regression for the missing
//      ESCAPE '\' clause), delete by id (idempotent false), unsubscribe-by-email
//      (case-insensitive + trimmed, false when nobody matches)
//   C. mailer: isMailConfigured truth table; full wire transcript against the fake server —
//      base64 user/pass lines, MAIL FROM/RCPT TO addresses, AUTH LOGIN sequence, dot-stuffed
//      payload ("." lines doubled, lone "." terminator present exactly once — regression for
//      the escaped-terminator hang), text and html variants, QUIT; 535 AUTH rejection throws
//      with the Gmail app-password hint and never reaches MAIL FROM.
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
let checks = 0;
const ok = (msg) => { checks++; console.log(`  ok ${msg}`); };

// ── environment: pinned BEFORE any lib import ───────────────────────────────────────────
process.env.SESSION_SECRET = "newsletter-regression-secret-0123456789abcdef0123456789";
process.env.BASE_PATH = "/test-base"; // absPath captures BASE_PATH at module load

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "newsletter-mailer-"));
process.env.BASESTACK_DB_FILE = path.join(tmpRoot, "newsletter-test.db");

// ── loader hooks: TS transpile + stubs for the Next-only modules ────────────────────────
register(pathToFileURL(path.join(ROOT, "scripts", "ts-hook.mjs")).href);
const STUBBED = ["server-only", "next/headers", "next/navigation"];
const stubHook = path.join(tmpRoot, "next-stub-hook.mjs");
fs.writeFileSync(
  stubHook,
  `const S = ${JSON.stringify(STUBBED)};
export async function resolve(specifier, context, nextResolve) {
  if (S.includes(specifier)) return { url: "virtual:next-stub", format: "module", shortCircuit: true };
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === "virtual:next-stub") return {
    format: "module",
    source: "const nf=(m)=>(...a)=>{throw new Error(m+' called outside request scope');}; export const cookies=nf('cookies'); export const headers=nf('headers'); export const redirect=nf('redirect'); export default {};",
    shortCircuit: true,
  };
  return nextLoad(url, context);
}`,
);
register(pathToFileURL(stubHook).href);

const { normalizeNewsletterEmail, unsubscribeToken, verifyUnsubscribeToken, unsubscribeUrl } =
  await import(new URL("../lib/unsubscribe.ts", import.meta.url).href);
const { absPath } = await import(new URL("../lib/absPath.ts", import.meta.url).href);
const {
  addNewsletter, countNewsletterSubscribers, listNewsletterSubscribers,
  deleteNewsletterSubscriber, deleteNewsletterByEmail,
} = await import(new URL("../lib/db.ts", import.meta.url).href);
const { sendPinned, isMailConfigured } = await import(new URL("../lib/mailer.ts", import.meta.url).href);

// ── fake SMTP server: canned replies, records the wire transcript ───────────────────────
// Sequence it expects (client is strictly request/reply): EHLO → AUTH LOGIN → <user> →
// <pass> → MAIL FROM → RCPT TO → DATA → <payload ending \r\n.\r\n> → QUIT. Anything before
// the DATA terminator is answered from preDataReplies; once DATA is seen, everything until
// "\r\n.\r\n" is captured as the message body (null ⇒ the client never terminated it).
function startFakeSmtp({ passReply = "235 2.7.0 Authentication successful\r\n" } = {}) {
  const sessions = [];
  const server = net.createServer((sock) => {
    sock.on("error", () => {});
    const sess = { transcript: "", dataSection: null, closed: new Promise((r) => sock.once("close", r)) };
    sessions.push(sess);
    let buf = "";
    let inData = false;
    let dataStart = 0;
    let step = 0;
    const preDataReplies = [
      "250 fake.basestack.test\r\n",                       // EHLO
      "334 VXNlcm5hbWU6\r\n",                             // AUTH LOGIN → username challenge
      "334 UGFzc3dvcmQ6\r\n",                             // username → password challenge
      passReply,                                          // password → auth result (235 | 535 …)
      "250 2.1.0 Ok\r\n",                                 // MAIL FROM
      "250 2.1.5 Ok\r\n",                                 // RCPT TO
      "354 End data with <CR><LF>.<CR><LF>\r\n",          // DATA
    ];
    sock.write("220 fake.basestack.test ESMTP ready\r\n");
    sock.on("data", (chunk) => {
      const s = chunk.toString("utf8");
      sess.transcript += s;
      buf += s;
      if (!inData) {
        let i;
        while ((i = buf.indexOf("\r\n")) !== -1) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (/^QUIT/i.test(line)) { sock.write("221 Bye\r\n"); sock.end(); return; }
          if (step < preDataReplies.length) {
            const enteringData = /^DATA/i.test(line) && step === preDataReplies.length - 1;
            sock.write(preDataReplies[step]);
            step++;
            if (enteringData) { inData = true; dataStart = sess.transcript.length; }
          }
        }
      } else if (buf.endsWith("\r\n.\r\n")) {
        // message body = everything after the DATA command up to (not incl.) the terminator
        sess.dataSection = sess.transcript.slice(dataStart, sess.transcript.length - 5);
        buf = "";
        inData = false;
        sock.write("250 2.0.0 Ok: queued as FAKE123\r\n");
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({
      port: server.address().port,
      sessions,
      close: () => new Promise((r) => server.close(() => r())),
    }));
  });
}

const sockets = [];
const fakes = [];
const connectFn = (host, port) => { const s = net.connect({ host, port }); sockets.push(s); return s; };

try {
  // ── A. unsubscribe tokens ─────────────────────────────────────────────────────────────
  {
    assert.equal(normalizeNewsletterEmail("  Foo@BAR.NL "), "foo@bar.nl");
    assert.equal(normalizeNewsletterEmail("already@lower.nl"), "already@lower.nl");
    ok("normalizeNewsletterEmail trims + lowercases");

    const t1 = unsubscribeToken("  Alice@Example.COM ");
    assert.equal(t1, unsubscribeToken("alice@example.com"), "token is normalization-invariant");
    assert.equal(t1, unsubscribeToken("Alice@Example.COM"), "token is deterministic per address");
    assert.equal(verifyUnsubscribeToken("Alice@Example.COM", t1), true);
    assert.equal(verifyUnsubscribeToken("alice@example.com", t1), true);
    ok("token round-trip verifies for raw and normalized spellings");

    // forgery rejection
    assert.equal(verifyUnsubscribeToken("mallory@example.com", t1), false, "wrong email");
    const flip = t1.at(-1) === "A" ? "B" : "A";
    assert.equal(verifyUnsubscribeToken("alice@example.com", t1.slice(0, -1) + flip), false, "tampered last char");
    assert.equal(verifyUnsubscribeToken("alice@example.com", t1.slice(0, -4)), false, "truncated token");
    assert.equal(verifyUnsubscribeToken("alice@example.com", ""), false, "empty token");
    assert.equal(verifyUnsubscribeToken("alice@example.com", "x".repeat(t1.length)), false, "same length, wrong content");
    ok("forged / tampered / truncated / empty tokens all rejected");

    // URL shape: BASE_PATH-aware (absPath wiring) + e/t query round-trip through verify()
    const url = unsubscribeUrl("  Bob@Example.COM ");
    assert.ok(url.startsWith("/test-base/uitschrijven?"), `url must carry BASE_PATH, got ${url}`);
    assert.equal(
      url,
      absPath(`/uitschrijven?e=${encodeURIComponent("bob@example.com")}&t=${unsubscribeToken("bob@example.com")}`),
      "url must be exactly absPath(/uitschrijven?e=…&t=…)",
    );
    const qs = new URLSearchParams(url.slice(url.indexOf("?") + 1));
    assert.equal(qs.get("e"), "bob@example.com", "email param is normalized");
    assert.equal(verifyUnsubscribeToken(qs.get("e"), qs.get("t")), true, "token in the URL verifies for its email");
    ok(`unsubscribeUrl is absPath-aware and self-verifying: ${url}`);
  }

  // ── B. subscriber CRUD + search ───────────────────────────────────────────────────────
  {
    assert.equal(countNewsletterSubscribers(), 0, "fresh db starts empty");
    assert.equal(addNewsletter("alice@example.com"), true);
    assert.equal(addNewsletter("bob@example.org"), true);
    assert.equal(addNewsletter("50%off@example.net"), true);    // literal % in the address
    assert.equal(addNewsletter("under_score@example.eu"), true); // literal _ in the address
    assert.equal(addNewsletter("alice@example.com"), false, "duplicate add returns false");
    assert.equal(countNewsletterSubscribers(), 4, "dedupe left no second row");
    ok("add/dedupe: first insert true, duplicate false, count stable");

    const all = listNewsletterSubscribers();
    assert.deepEqual(
      all.map((r) => r.email),
      ["50%off@example.net", "alice@example.com", "bob@example.org", "under_score@example.eu"],
      "list is ordered by email COLLATE NOCASE",
    );
    assert.equal(typeof all[0].id, "number");
    assert.ok(all[0].created_at > 0, "created_at stamped by the schema default");
    assert.equal(listNewsletterSubscribers("").length, 4);
    assert.equal(listNewsletterSubscribers("   ").length, 4, "blank query lists everyone");
    ok("list shape + NOCASE ordering + blank-query-all");

    assert.deepEqual(listNewsletterSubscribers("ALICE").map((r) => r.email), ["alice@example.com"], "search is case-insensitive");
    assert.deepEqual(listNewsletterSubscribers("@example.org").map((r) => r.email), ["bob@example.org"], "substring search works");
    ok("case-insensitive partial search");

    // LIKE metacharacters must be literal (regression: escaping without ESCAPE '\' matched nothing)
    assert.deepEqual(listNewsletterSubscribers("%").map((r) => r.email), ["50%off@example.net"], "'%' searches the literal percent sign");
    assert.deepEqual(listNewsletterSubscribers("_").map((r) => r.email), ["under_score@example.eu"], "'_' searches the literal underscore");
    ok("search escapes % and _ as literal characters");

    const bob = all.find((r) => r.email === "bob@example.org");
    assert.equal(deleteNewsletterSubscriber(bob.id), true);
    assert.equal(deleteNewsletterSubscriber(bob.id), false, "deleting the same id twice is a no-op");
    assert.equal(countNewsletterSubscribers(), 3);
    ok("delete by id works and is idempotent");

    assert.equal(deleteNewsletterByEmail("  ALICE@EXAMPLE.COM  "), true, "unsubscribe-by-email trims + ignores case");
    assert.equal(deleteNewsletterByEmail("alice@example.com"), false, "second unsubscribe finds nobody");
    assert.deepEqual(listNewsletterSubscribers().map((r) => r.email), ["50%off@example.net", "under_score@example.eu"]);
    ok("deleteNewsletterByEmail is case-insensitive + trimmed, false when unknown");
  }

  // ── C. mailer ─────────────────────────────────────────────────────────────────────────
  {
    // truth table: everything but `from` required; falsy values count as missing
    const full = { host: "smtp.gmail.com", port: 465, user: "info@example.test", pass: "abcd efgh ijkl mnop" };
    assert.equal(isMailConfigured(full), true);
    assert.equal(isMailConfigured({ ...full, from: "" }), true, "from is optional");
    for (const key of ["host", "port", "user", "pass"]) {
      const partial = { ...full }; delete partial[key];
      assert.equal(isMailConfigured(partial), false, `missing ${key} ⇒ not configured`);
    }
    assert.equal(isMailConfigured({}), false);
    assert.equal(isMailConfigured(null), false);
    assert.equal(isMailConfigured(undefined), false);
    assert.equal(isMailConfigured({ ...full, port: 0 }), false, "falsy port counts as missing");
    ok("isMailConfigured truth table (host/port/user/pass required, from optional)");

    // happy path over the wire
    const fake = await startFakeSmtp(); fakes.push(fake);
    const cfg = { host: "127.0.0.1", port: fake.port, user: "smtp-user@example.test", pass: "abcd efgh ijkl mnop", from: "newsletter@basestack.test" };
    const mail = {
      to: "subscriber@example.test",
      subject: "Nieuwsbrief-december",
      text: ".first line starts with a dot\nplain middle line\n..starts with two dots\nlast line",
    };
    await sendPinned(cfg, mail, connectFn, 5000);

    const sess = fake.sessions[0];
    // QUIT is written right before the client half-closes; the server only records it when
    // its 'data' event runs. Wait for the session to close (bounded) so this assert is a
    // statement about the wire, not about event-loop scheduling.
    await Promise.race([sess.closed, new Promise((r) => setTimeout(r, 2000))]);
    const lines = sess.transcript.split("\r\n");
    assert.ok(lines.includes(Buffer.from(cfg.user).toString("base64")), "wire carries the base64 SMTP user");
    assert.ok(lines.includes(Buffer.from(cfg.pass).toString("base64")), "wire carries the base64 app password");
    assert.ok(sess.transcript.includes("EHLO basestack\r\n"), "EHLO issued");
    assert.ok(sess.transcript.includes("AUTH LOGIN\r\n"), "AUTH LOGIN issued");
    assert.ok(sess.transcript.includes(`MAIL FROM:<${cfg.from}>\r\n`), "MAIL FROM carries the sender address");
    assert.ok(sess.transcript.includes(`RCPT TO:<${mail.to}>\r\n`), "RCPT TO carries the recipient");
    assert.ok(sess.transcript.includes("QUIT\r\n"), "QUIT closes the session");
    ok("wire transcript: EHLO → AUTH LOGIN(base64 user/pass) → MAIL FROM/RCPT TO → DATA → QUIT");

    // DATA payload: terminated by a LONE "." line, dotted content lines doubled
    const data = sess.dataSection;
    assert.ok(data !== null, "DATA must be terminated by a lone '.' line (regression: the terminator itself got escaped → message never completed)");
    const dlines = data.split("\r\n");
    assert.ok(dlines[0].startsWith("From: "), "payload opens with a From header");
    assert.ok(dlines.includes(`To: <${mail.to}>`), "To header present");
    assert.ok(dlines.some((l) => l.startsWith("Subject: ")), "Subject header present");
    assert.ok(dlines.includes("MIME-Version: 1.0"), "MIME-Version present");
    assert.ok(dlines.includes("Content-Type: text/plain; charset=UTF-8"), "text mail declares text/plain");
    assert.ok(dlines.includes("..first line starts with a dot"), "leading '.' doubled (dot-stuffing)");
    assert.ok(dlines.includes("...starts with two dots"), "two leading dots → three (one stuffed per RFC 5321 §4.5.2)");
    assert.ok(dlines.includes("plain middle line") && dlines.includes("last line"), "undotted lines untouched");
    ok("DATA payload: dot-stuffed ('.' lines doubled), lone '.' terminator, headers intact");

    // html variant
    const fake2 = await startFakeSmtp(); fakes.push(fake2);
    await sendPinned(
      { ...cfg, port: fake2.port },
      { to: "html@example.test", subject: "HTML editie", html: "<p>Hi</p>\n<a href=\"https://x.test/u\">uitschrijven</a>" },
      connectFn, 5000,
    );
    const d2 = fake2.sessions[0].dataSection;
    assert.ok(d2 !== null && d2.includes("<p>Hi</p>"), "html body delivered intact");
    assert.ok(d2.split("\r\n").includes("Content-Type: text/html; charset=UTF-8"), "html mail declares text/html");
    ok("html variant sends text/html with the body preserved");

    // AUTH rejection → app-password hint, and nothing sent after the failure
    const fake3 = await startFakeSmtp({ passReply: "535 5.7.8 Username and Password not accepted\r\n" }); fakes.push(fake3);
    await assert.rejects(
      () => sendPinned({ ...cfg, port: fake3.port }, mail, connectFn, 5000),
      (err) => /AUTH failed/.test(err.message) && /apppasswords/.test(err.message),
    );
    assert.ok(!fake3.sessions[0].transcript.includes("MAIL FROM"), "no MAIL FROM after AUTH rejection");
    ok("535 AUTH rejection throws with the Gmail app-password hint; no mail sent");
  }

  console.log(`newsletter-mailer: all ${checks} checks passed (3 groups)`);
} finally {
  for (const s of sockets) { try { s.destroy(); } catch {} }
  for (const f of fakes) { try { await f.close(); } catch {} }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}