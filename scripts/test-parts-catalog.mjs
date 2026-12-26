// Parts catalog decoupled from Service into Voorraad + article fields (buy-in, VAT incl/excl,
// stock, wholesaler link) — HTTP level on a disposable installation. The factuur flow keeps
// selecting from the catalog and links back to its management page.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(root, ".partscat-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "demo1234" };
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // ── schema: the article-field migration ran on this fresh install ─────────
  const Database = (await import("better-sqlite3")).default;
  const dbFile = process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db");
  {
    const cols = new Database(dbFile).prepare("PRAGMA table_info(parts_catalog)").all().map((c) => c.name);
    for (const col of ["buy_price_cents", "buy_price_incl_cents", "sale_price_excl_cents", "stock_qty", "wholesaler_url", "notitie", "buy_vat_incl"]) {
      assert.ok(cols.includes(col), `parts_catalog missing column ${col}`);
    }
  }
  // The VAT factor the app derives with: configured default_vat_rate (percent), 21 fallback.
  const vatSetting = new Database(dbFile).prepare("SELECT value FROM settings WHERE key='default_vat_rate'").get()?.value;
  const FACTOR = 1 + (/^\d{1,3}(\.\d{1,2})?$/.test(String(vatSetting ?? "").trim()) ? Math.min(100, Number(vatSetting)) : 21) / 100;

  // ── HTTP level ────────────────────────────────────────────────────────────
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "inherit" });
  let login;
  for (let i = 0; i < 100 && !login; i++) {
    await delay(150);
    try { login = await (await fetch(base + "/admin/login")).text(); } catch {}
  }
  assert.ok(login, "server did not start");
  const loginAction = login.match(/name="(\$ACTION_ID_\w+)"/)[1];

  async function loginAs(username, password) {
    const f = new FormData();
    f.set(loginAction, "");
    f.set("username", username);
    f.set("password", password);
    const res = await fetch(base + "/admin/login", { method: "POST", headers: { origin: base }, body: f, redirect: "manual" });
    assert.ok([302, 303, 307].includes(res.status), `login ${username} should redirect, got ${res.status}`);
    const cookie = res.headers.getSetCookie?.()?.[0] ?? res.headers.get("set-cookie");
    assert.ok(cookie, `no session cookie for ${username}`);
    return { headers: { cookie: cookie.split(";")[0] } };
  }

  function extractActionId(html, marker) {
    const i = html.indexOf(marker);
    assert.ok(i >= 0, `mark ${marker} not found in HTML`);
    // React SSR reorders attributes; scope to the enclosing <form> instead of a window
    const start = html.lastIndexOf("<form", i);
    assert.ok(start >= 0, `no <form before ${marker}`);
    const end = html.indexOf("</form>", i);
    const formHtml = html.slice(start, end < 0 ? undefined : end);
    let found = null;
    for (const part of formHtml.split('name="')) {
      if (part.startsWith("$ACTION_ID_")) { found = part.slice(0, part.indexOf(String.fromCharCode(34))); break; }
    }
    assert.ok(found, `no $ACTION_ID in the form containing ${marker}`);
    return found;
  }

  const owner = await loginAs("eigenaar", "demo1234");

  // Nav: the catalog now sits under Voorraad, not under Service.
  const shell = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(shell, /href="[^"]*\/admin\/parts"/, "sidebar links to the parts page");
  const navParts = shell.indexOf('/admin/parts');
  const navInkoop = shell.indexOf('/admin/inkoop');
  const navBikes = shell.indexOf('/admin/bikes');
  assert.ok(navBikes < navParts && navParts < navInkoop, "catalog nav item sits inside the Voorraad group");

  // Service list: catalog management is gone from there.
  const serviceHtml = await (await fetch(base + "/admin/service", { headers: owner.headers })).text();
  assert.ok(!serviceHtml.includes("Onderdelencatalogus beheren"), "catalog block removed from the service list");

  // Catalog page: add an article with every field filled in.
  const parts0 = await (await fetch(base + "/admin/parts", { headers: owner.headers })).text();
  assert.match(parts0, /Onderdelencatalogus/, "parts page renders");
  const addAction = extractActionId(parts0, 'name="buy_price"');
  const af = new FormData();
  af.set(addAction, "");
  af.set("name", "Testonderdeel X");
  af.set("price", "37.50");
  af.set("buy_price", "12.34");
  af.set("stock_qty", "7");
  af.set("wholesaler_url", "https://example.com/grosseur");
  af.set("notitie", "Testnotitie");
  const addRes = await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: af, redirect: "manual" });
  assert.ok([302, 303, 307].includes(addRes.status), `add POST should redirect, got ${addRes.status}`);

  // A javascript: wholesaler link must be dropped (scheme validation in lib/db.ts).
  const badAction = extractActionId(parts0, 'name="buy_price"');
  const bf = new FormData();
  bf.set(badAction, "");
  bf.set("name", "BadLinkonderdeel");
  bf.set("price", "1.00");
  bf.set("wholesaler_url", "javascript:alert(1)");
  await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: bf, redirect: "manual" });

  const parts1 = await (await fetch(base + "/admin/parts", { headers: owner.headers })).text();
  assert.match(parts1, /Testonderdeel X/, "added article shows in the list");
  assert.match(parts1, />7</, "stock count renders");
  assert.match(parts1, /href="https:\/\/example\.com\/grosseur"/, "wholesaler link renders as a link");
  // The cell shows the site's own name (host without www), not a generic label.
  {
    const hrefIdx = parts1.indexOf('href="https://example.com/grosseur"');
    const tagEnd = parts1.indexOf(">", hrefIdx);
    const inner = parts1.slice(tagEnd, parts1.indexOf("</a>", tagEnd));
    assert.ok(inner.includes("example.com"), "link label is the domain name");
    assert.ok(!inner.includes("Grosseur") && !inner.includes("Leverancier"), "generic label replaced by the site name");
    assert.match(parts1, /title="https:\/\/example\.com\/grosseur"/, "full URL on hover (title)");
  }
  assert.ok(!parts1.includes("javascript:"), "javascript: wholesaler url was dropped");
  assert.match(parts1, /Testnotitie/, "notitie renders (name tooltip)");

  // The stored row carries the cents-exact values.
  {
    const row = new Database(dbFile).prepare("SELECT * FROM parts_catalog WHERE name='Testonderdeel X'").get();
    assert.equal(row.price_cents, 3750);
    assert.equal(row.buy_price_cents, 1234);
    assert.equal(row.buy_price_incl_cents, Math.round(1234 * FACTOR), "buy incl auto-calculated");
    assert.equal(row.sale_price_excl_cents, Math.round(3750 / FACTOR), "sale excl auto-calculated");
    assert.equal(row.stock_qty, 7);
    assert.equal(row.notitie, "Testnotitie");
    const bad = new Database(dbFile).prepare("SELECT wholesaler_url FROM parts_catalog WHERE name='BadLinkonderdeel'").get();
    assert.equal(bad.wholesaler_url, "", "stored wholesaler url is empty for non-http scheme");
  }

  // Edit: change stock + sale price through the edit form (marker hits the EDIT form only).
  const editAction = extractActionId(parts1, 'name="wholesaler_url" value=');
  const uf = new FormData();
  uf.set(editAction, "");
  uf.set("id", String(new Database(dbFile).prepare("SELECT id FROM parts_catalog WHERE name='Testonderdeel X'").get().id));
  uf.set("name", "Testonderdeel X");
  uf.set("price", "45.00");
  uf.set("buy_price", "12.34");
  uf.set("stock_qty", "9");
  uf.set("wholesaler_url", "https://example.com/grosseur");
  uf.set("notitie", "Bijgewerkte notitie");
  const editRes = await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: uf, redirect: "manual" });
  assert.ok([302, 303, 307].includes(editRes.status), `edit POST should redirect, got ${editRes.status}`);
  {
    const row = new Database(dbFile).prepare("SELECT price_cents, stock_qty, sale_price_excl_cents, notitie FROM parts_catalog WHERE name='Testonderdeel X'").get();
    assert.equal(row.price_cents, 4500, "sale price updated");
    assert.equal(row.stock_qty, 9, "stock updated");
    assert.equal(row.sale_price_excl_cents, Math.round(4500 / FACTOR), "sale excl recalculated on edit");
    assert.equal(row.notitie, "Bijgewerkte notitie", "notitie updated on edit");
  }

  // VAT direction: an article bought incl. btw — the checkbox flips which amount was entered.
  const inclAction = extractActionId(parts1, 'name="buy_price"');
  const cf = new FormData();
  cf.set(inclAction, "");
  cf.set("name", "InclBtwonderdeel");
  cf.set("price", "24.20");
  cf.set("buy_price", "12.10");
  cf.set("buy_vat_incl", "on");
  cf.set("stock_qty", "3");
  const inclRes = await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: cf, redirect: "manual" });
  assert.ok([302, 303, 307].includes(inclRes.status), `incl-VAT add POST should redirect, got ${inclRes.status}`);
  const parts2 = await (await fetch(base + "/admin/parts", { headers: owner.headers })).text();
  assert.match(parts2, /InclBtwonderdeel/, "incl-VAT article shows in the list");
  assert.match(parts2, /value="12\.10"/, "edit form prefills the entered incl. amount (not a re-rounded excl. one)");
  {
    const db = new Database(dbFile);
    const row = db.prepare("SELECT * FROM parts_catalog WHERE name='InclBtwonderdeel'").get();
    assert.equal(row.buy_vat_incl, 1, "VAT-inclusive flag stored");
    assert.equal(row.buy_price_incl_cents, 1210, "entered amount is kept as the incl. price");
    assert.equal(row.buy_price_cents, Math.round(1210 / FACTOR), "excl. derived by ÷factor when bought incl.");
    // Flip back to excl. mode through its edit form (no checkbox → excl.)
    const flipAction = extractActionId(parts2, 'value="InclBtwonderdeel"');
    const ff = new FormData();
    ff.set(flipAction, "");
    ff.set("id", String(row.id));
    ff.set("name", "InclBtwonderdeel");
    ff.set("price", "24.20");
    ff.set("buy_price", "12.34");
    ff.set("stock_qty", "3");
    await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: ff, redirect: "manual" });
    const flipped = db.prepare("SELECT buy_vat_incl, buy_price_cents, buy_price_incl_cents FROM parts_catalog WHERE name='InclBtwonderdeel'").get();
    assert.equal(flipped.buy_vat_incl, 0, "checkbox off restores excl. mode");
    assert.equal(flipped.buy_price_cents, 1234);
    assert.equal(flipped.buy_price_incl_cents, Math.round(1234 * FACTOR));
  }

  // Factuur flow: a job page keeps catalog selection AND links back to the management page.
  {
    const db = new Database(dbFile);
    const jobId = db.prepare("INSERT INTO service_jobs (customer_name, description) VALUES ('Testklant','catalogus-koppeling')").run().lastInsertRowid;
    const jobHtml = await (await fetch(base + `/admin/service/${jobId}`, { headers: owner.headers })).text();
    assert.match(jobHtml, /Onderdeel uit catalogus/, "factuur page still selects from the catalog");
    assert.match(jobHtml, /href="[^"]*\/admin\/parts"/, "factuur page links to catalog management");
  }

  // Stock follows the sale: adding a part to a job changes nothing; ISSUING the factuur deducts
  // the catalog quantities once; a full credit puts them back (lib/invoices.ts post()).
  {
    const db = new Database(dbFile);
    // Article with stock 4, through the HTTP add form.
    const stAction = extractActionId(parts2, 'name="buy_price"');
    const sf = new FormData();
    sf.set(stAction, "");
    sf.set("name", "Voorraadjie");
    sf.set("price", "10.00");
    sf.set("buy_price", "5.00");
    sf.set("stock_qty", "4");
    await fetch(base + "/admin/parts", { method: "POST", headers: owner.headers, body: sf, redirect: "manual" });
    const stockOf = () => db.prepare("SELECT stock_qty FROM parts_catalog WHERE name='Voorraadjie'").get().stock_qty;
    assert.equal(stockOf(), 4, "fresh article starts at stock 4");

    // Job + 2× Voorraadjie — still unsold, so stock must stay 4.
    const jobId = db.prepare("INSERT INTO service_jobs (customer_name, description) VALUES ('Voorraadjie-klant','voorraad-test')").run().lastInsertRowid;
    const jobHtml = await (await fetch(base + `/admin/service/${jobId}`, { headers: owner.headers })).text();
    const partAction = extractActionId(jobHtml, 'name="part_id"');
    const pf = new FormData();
    pf.set(partAction, "");
    pf.set("job_id", String(jobId));
    pf.set("part_id", String(db.prepare("SELECT id FROM parts_catalog WHERE name='Voorraadjie'").get().id));
    pf.set("qty", "2");
    await fetch(base + `/admin/service/${jobId}`, { method: "POST", headers: owner.headers, body: pf, redirect: "manual" });
    assert.equal(stockOf(), 4, "adding a part to a job does not change stock yet");

    // Save the factuur concept (invoice row exists, still unissued).
    const html1 = await (await fetch(base + `/admin/service/${jobId}`, { headers: owner.headers })).text();
    const saveAction = extractActionId(html1, 'name="vat_rate"');
    const cf = new FormData();
    cf.set(saveAction, "");
    cf.set("job_id", String(jobId));
    cf.set("vat_rate", "21");
    await fetch(base + `/admin/service/${jobId}`, { method: "POST", headers: owner.headers, body: cf, redirect: "manual" });
    assert.equal(stockOf(), 4, "a saved concept does not change stock yet");

    // Issue it: the posting form's hidden inputs (SSR attribute order varies — read per tag).
    const html2 = await (await fetch(base + `/admin/service/${jobId}`, { headers: owner.headers })).text();
    const kindIdx = html2.indexOf('name="kind"');
    assert.ok(kindIdx >= 0, "posting form present after concept save");
    const formHtml = html2.slice(html2.lastIndexOf("<form", kindIdx), html2.indexOf("</form>", kindIdx));
    const hidden = {};
    for (const tag of formHtml.match(/<input[^>]*>/g) ?? []) {
      const n = tag.match(/name="([^"]+)"/)?.[1];
      if (n && !(n in hidden)) hidden[n] = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    }
    assert.ok(hidden.invoice_id && hidden.version, "posting inputs found");
    const postIssue = new FormData();
    for (const [k, v] of Object.entries(hidden)) postIssue.set(k, v);
    await fetch(base + `/admin/service/${jobId}`, { method: "POST", headers: owner.headers, body: postIssue, redirect: "manual" });
    assert.equal(stockOf(), 2, "issuing the factuur deducted 2 of 4 → stock 2");

    // Full credit puts the stock back.
    const html3 = await (await fetch(base + `/admin/service/${jobId}`, { headers: owner.headers })).text();
    const creditIdx = html3.indexOf('value="credit"');
    assert.ok(creditIdx >= 0, "credit form present after issuing");
    const creditForm = html3.slice(html3.lastIndexOf("<form", creditIdx), html3.indexOf("</form>", creditIdx));
    const hiddenC = {};
    for (const tag of creditForm.match(/<input[^>]*>/g) ?? []) {
      const n = tag.match(/name="([^"]+)"/)?.[1];
      if (n && !(n in hiddenC)) hiddenC[n] = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    }
    const postCredit = new FormData();
    for (const [k, v] of Object.entries(hiddenC)) postCredit.set(k, v);
    await fetch(base + `/admin/service/${jobId}`, { method: "POST", headers: owner.headers, body: postCredit, redirect: "manual" });
    assert.equal(stockOf(), 4, "a full credit restores the stock");
  }

  console.log("ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}