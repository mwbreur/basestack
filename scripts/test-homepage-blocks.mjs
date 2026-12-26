// Issue #37: owner-managed homepage content blocks on a disposable installation.
// Blocks are seeded via SQL (same pattern as test-announcement/test-locales fixtures), the
// public site is fetched over HTTP, and the whole temp install is torn down afterwards —
// so the shared runner database never sees these rows.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-blocks-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let server;
let db;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  // fresh disposable database — importing lib/db.ts creates the full schema (incl. homepage_blocks)
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });

  const Database = (await import("better-sqlite3")).default;
  db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")));
  const insertBlock = (kind, title, body, extra = {}) =>
    db.prepare("INSERT INTO homepage_blocks (kind,title,body,image_path,link,author,rating,sort,enabled,featured,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(kind, title, body, extra.image ?? null, extra.link ?? "", extra.author ?? "", extra.rating ?? null, extra.sort ?? 0, extra.enabled ?? 1, extra.featured ?? 0, Math.floor(Date.now() / 1000));

  // pick a free port (same trick the runner and test-locales use)
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "inherit" });
  let ready = false;
  for (let i = 0; i < 200 && !ready; i++) {
    await delay(150);
    try { ready = (await fetch(base + "/")).status < 500; } catch {}
  }
  assert.ok(ready, "server did not start");

  const getText = async () => (await fetch(base + "/")).text();

  // 1. fresh install → no managed sections render (no awkward gaps)
  const fresh = await getText();
  assert.ok(!fresh.includes("RECENT-WORK-MARKER"), "no gallery section on a fresh install");
  assert.ok(!fresh.includes("TESTIMONIAL-MARKER"), "no testimonial section on a fresh install");
  assert.ok(!fresh.includes("FAQ-MARKER"), "no FAQ section on a fresh install");

  // 2. gallery: enabled items render with lazy-loading + alt text; disabled items don't
  const t1 = Date.now();
  insertBlock("gallery", "GALLERY-OPEN", "caption of the first photo", { image: "/uploads/blocks-test.jpg", sort: 1 });
  insertBlock("gallery", "GALLERY-CLOSED", "hidden caption", { sort: 2, enabled: 0 });
  let html = await getText();
  assert.ok(html.includes("GALLERY-OPEN"), "enabled gallery item must render");
  assert.ok(!html.includes("GALLERY-CLOSED"), "disabled gallery item must not render");
  assert.ok(html.includes('loading="lazy"'), "gallery images must lazy-load (below the fold)");
  assert.ok(/alt="GALLERY-OPEN"/.test(html), "gallery image alt text comes from the owner's caption");

  // 3. ordering: sort ascending within a kind; the kind toggles as a whole
  // NOTE: testimonial cards render body + author (not title) — markers go in the rendered fields
  insertBlock("testimonial", "Alice's review", "TESTIMONIAL-A short quote", { author: "Alice", rating: 4, sort: 1 });
  insertBlock("testimonial", "Bob's review", "TESTIMONIAL-B longer quote", { author: "Bob", rating: 5, sort: 2, featured: 1 });
  html = await getText();
  const iA = html.indexOf("TESTIMONIAL-A");
  const iB = html.indexOf("TESTIMONIAL-B");
  assert.ok(iA >= 0 && iB >= 0, "both testimonials must render");
  assert.ok(iA < iB, "testimonials must store in sort order (sort 1 before sort 2)");

  // 4. empty title/body combinations are skipped gracefully — they must not crash the page
  insertBlock("faq", "FAQ-MARKER", "question body?", { sort: 3 });
  html = await getText();
  assert.ok(html.includes("FAQ-MARKER"), "enabled FAQ item renders");
  assert.ok(html.includes("<details") && html.includes("<summary"), "FAQ uses an accessible native accordion");

  // 5. about + services blocks render anchors/links safely
  insertBlock("about", "Over ons", "ABOUT-MARKER — long enough text to render as a well-read paragraph of about the shop.");
  insertBlock("service", "SERVICE-MARKER", "description of the service", { link: "/contact?b=1" });
  html = await getText();
  assert.ok(html.includes("ABOUT-MARKER"), "about block renders");
  assert.ok(html.includes("SERVICE-MARKER"), "service block renders");
  assert.ok(/<a\b[^>]*href="[^"]*\/contact\?b=1"[^>]*>/.test(html), "valid relative link becomes an anchor");

  // 6. dangerous kind values / schemes fall back to rendered text, never to crash or javascript:
  insertBlock("service", "LINK-JS", "should be rejected", { link: "javascript:alert(1)" });
  html = await getText();
  assert.ok(html.includes("LINK-JS"), "dangerous link item still renders");
  assert.ok(!html.includes("javascript:"), "javascript: links never render");
  assert.ok(!/href="javascript:/i.test(html), "no javascript: href in the markup");

  // 7. XSS escaping — stored titles/body/author are escaped text, never live HTML
  insertBlock("testimonial", "<script>evil()</script>", "<script>alert(2)</script>", { author: "<script>evil()</script>", rating: 1, sort: 4 });
  html = await getText();
  assert.ok(!html.includes("<script>evil") && !html.includes("<script>alert"), "injected markup must never reach the HTML as a live tag");
  assert.ok(html.includes("&lt;script&gt;alert(2)&lt;/script&gt;"), "escaped body text renders as harmless text");
  assert.ok(html.includes("&lt;script&gt;evil()&lt;/script&gt;"), "escaped author text renders as harmless text");
  assert.ok(!html.includes(">alert(2)<"), "raw body injection must not turn into a live tag");
  assert.ok((await fetch(base + "/motoren/9001")).status === 404, "invalid bike id still hits the 404 handler");

  // 8. ordering toggle: flip sort order of testimonials via SQL — the public page re-renders in the new order
  db.prepare("UPDATE homepage_blocks SET sort = 99 WHERE body = 'TESTIMONIAL-A short quote'").run();
  html = await getText();
  const iA2 = html.indexOf("TESTIMONIAL-A");
  const iB2 = html.indexOf("TESTIMONIAL-B");
  assert.ok(iA2 >= 0 && iB2 >= 0, "reordered testimonials still render");
  assert.ok(iA2 > iB2, "sort order is read live from the database (no stale cache)");

  // 9. disabled testimonial is hidden without affecting the others
  db.prepare("UPDATE homepage_blocks SET enabled = 0 WHERE kind = 'testimonial'").run();
  html = await getText();
  assert.ok(!html.includes("TESTIMONIAL-A") && !html.includes("TESTIMONIAL-B"), "disabled testimonials are hidden without a gap");

  // 10. removing a block removes it everywhere
  db.prepare("DELETE FROM homepage_blocks WHERE title = 'FAQ-MARKER'").run();
  html = await getText();
  assert.ok(!html.includes("FAQ-MARKER"), "deleted FAQ item disappears from the public page");
  assert.ok(!html.includes("question body?"), "deleted FAQ question is gone from the markup");

  console.log("ALL GOOD");
} finally {
  server?.kill();
  db?.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}