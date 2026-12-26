// Issue #38A: per-route SEO metadata (canonical/OG/Twitter), LocalBusiness JSON-LD,
// sitemap.xml and robots.txt — verified against a disposable installation, same pattern
// as test-announcement.mjs / test-locales.mjs so the shared runner DB is never touched.
// All URL assertions are suffix-based: .env.local may mount the app under a sub-path
// (portal deploy) and Next bakes basePath into build-time values (see test-announcement).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-seo-test-"));
// The spawn env below forces BASE_PATH="" — that value wins over .env.local for server
// routing (verified: with it set, the app serves at "/" regardless of the deploy mount),
// so every route is fetched from the domain root. Only NEXT_PUBLIC_ORIGIN-driven absolute
// URLs (canonical/OG) keep the deploy mount; assertions are suffix-based either way.
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: "seo-test" };
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  // fresh disposable database — importing lib/db.ts creates the full schema
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });

  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 200 && !ready; i++) {
    await delay(150);
    try { ready = (await fetch(base + "/")).status < 500; } catch {}
  }
  assert.ok(ready, "server did not start");

  const get = async (p) => {
    const res = await fetch(base + p);
    assert.equal(res.status, 200, `${p} should render`);
    return res.text();
  };

  // 1. homepage: title, canonical, OG + Twitter cards, LocalBusiness JSON-LD
  const home = await get("/");
  assert.match(home, /<title[^>]*>[^<]+<\/title>/, "homepage must expose a non-empty <title>");
  assert.match(home, /<link[^>]*rel="canonical"[^>]*href="https?:\/\/[^"]+"/, "homepage must expose an absolute canonical URL");
  const ogTitle = home.match(/<meta property="og:title" content="([^"]+)"/);
  assert.ok(ogTitle && ogTitle[1].length > 0, "homepage must expose a non-empty og:title");
  assert.match(home, /<meta property="og:image" content="[^"]+"/, "homepage must expose an OG image");
  assert.match(home, /<meta name="twitter:card" content="summary_large_image"/, "homepage must expose a Twitter summary_large_image card");
  const ld = home.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s);
  assert.ok(ld, "homepage must embed LocalBusiness JSON-LD");
  const parsed = JSON.parse(ld[1]); // \u003c-escapes in the source decode back to "<"
  assert.equal(parsed["@type"], "LocalBusiness", "JSON-LD must be typed LocalBusiness");
  assert.ok(parsed.name, "LocalBusiness JSON-LD must carry the business name");

  // 2. every other public route renders its own canonical + OG block (suffix-based: robust
  //    under both root and sub-path mounts)
  for (const p of ["/contact", "/motoren", "/onderhoud", "/over", "/inkoop", "/privacy", "/voorwaarden"]) {
    const html = await get(p);
    assert.match(html, new RegExp(`<link[^>]*rel="canonical"[^>]*href="[^"]*${p.replace(/\//g, "\\/")}"`), `${p} must carry its own canonical URL`);
    assert.match(html, /<meta property="og:title" content="[^"]+"/, `${p} must expose an OG title`);
  }

  // 3. sitemap lists all static routes (bike entries are content-driven; the static set is what #38 fixes)
  const sitemap = await get("/sitemap.xml");
  assert.match(sitemap, /<urlset/, "sitemap must be a urlset");
  for (const p of ["/motoren", "/contact", "/over", "/onderhoud", "/inkoop", "/privacy", "/voorwaarden"]) {
    assert.ok(sitemap.replace(/\s/g, "").includes(p + "<") || sitemap.includes(p + "<") || sitemap.includes(p + "</loc>"), `sitemap must list ${p}`);
  }

  // 4. robots.txt allows crawling and points at the sitemap
  const robots = await get("/robots.txt");
  assert.match(robots, /User-[Aa]gent: \*/, "robots must apply to all user agents");
  assert.match(robots, /Allow: \//, "robots must allow full crawling");
  assert.match(robots, /Sitemap: \S+\/sitemap\.xml/, "robots must reference the sitemap URL");

  console.log("SEO OK");
} finally {
  server?.kill();
  fs.rmSync(cwd, { recursive: true, force: true });
}
