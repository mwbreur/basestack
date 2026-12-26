// Real schema and rendered admin actions in a disposable installation.
// Issued documents deliberately cannot be cleaned out of a shared database.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import Database from "better-sqlite3";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-invoice-test-"));
const env = {
  ...process.env,
  BASE_PATH: "",
  COOKIE_SECURE: "false",
  SESSION_SECRET: crypto.randomUUID(),
  BASESTACK_SEED_PASSWORD: "demo1234",
};
let server, db;
try {
  for (const name of [".next", "public", "node_modules"])
    fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync("scripts/seed.mjs", path.join(cwd, "scripts/seed.mjs"));
  const init = () =>
    execFileSync(
      process.execPath,
      ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")],
      { cwd, env },
    );
  init();
  db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data/motoschurink.db")), {
    fileMustExist: true,
  });
  const columns = db.pragma("table_info(invoices)").map((c) => c.name);
  for (const name of ["vat_rate", "delivery_text"])
    assert.ok(columns.includes(name), name);
  const legacy = db
    .prepare("INSERT INTO service_jobs(description) VALUES('Legacy')")
    .run().lastInsertRowid;
  const frozen = {
    version: 1,
    issuedAt: 1700000000,
    items: [
      {
        id: 1,
        kind: "labor",
        label: "Original",
        qty: 1,
        unit_price_cents: 500,
      },
    ],
    subtotal: 500,
    vatRate: 21,
    vatCents: 105,
    total: 605,
  };
  db.prepare(
    "INSERT INTO invoices(job_id,issued_at,issued_snapshot,total_cents,invoice_number) VALUES(?,?,?,?,?)",
  ).run(legacy, frozen.issuedAt, JSON.stringify(frozen), 605, "Legacy-7");
  init();
  init();
  const read = (id, kind = "invoice") =>
    JSON.parse(
      db
        .prepare(
          "SELECT snapshot FROM invoice_documents WHERE job_id=? AND kind=?",
        )
        .pluck()
        .get(id, kind),
    );
  assert.equal(read(legacy).gross_cents, 605);
  assert.equal(read(legacy).items[0].label, "Original");
  execFileSync(process.execPath, ["scripts/seed.mjs"], { cwd, env });
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(
    process.execPath,
    [
      path.join(root, "node_modules/next/dist/bin/next"),
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    { cwd, env, stdio: "inherit" },
  );
  let login;
  for (let i = 0; i < 100 && !login; i++) {
    await delay(150);
    try {
      login = await (await fetch(base + "/admin/login")).text();
    } catch {}
  }
  assert.ok(login, "isolated server did not start");
  const headers = { origin: base };
  const submit = (url, body) =>
    fetch(url, { method: "POST", headers, redirect: "manual", body });
  const auth = new FormData();
  auth.set(login.match(/name="(\$ACTION_ID_\w+)"/)[1], "");
  auth.set("username", "eigenaar");
  auth.set("password", "demo1234");
  const response = await submit(base + "/admin/login", auth);
  headers.cookie = response.headers.get("set-cookie").split(";")[0];
  const job = db
    .prepare("INSERT INTO service_jobs(description) VALUES('Workshop')")
    .run().lastInsertRowid;
  db.prepare(
    "INSERT INTO service_job_items(job_id,label,qty,kind,unit_price_cents) VALUES(?,'OriginalLabor',1,'labor',1050)",
  ).run(job);
  const url = base + "/admin/service/" + job;
  const get = async (path = "") => {
    const res = await fetch(url + path, { headers });
    assert.equal(res.status, 200);
    return res.text();
  };
  async function form(marker) {
    const html = await get();
    const source = html
      .match(/<form\b.*?<\/form>/gs)
      .find((f) => f.includes(marker) && !f.includes('name="item_id"'));
    assert.ok(source, "missing form " + marker);
    const fd = new FormData();
    for (const m of source.matchAll(/name="([^"]+)"(?: value="([^"]*)")?/g))
      fd.set(m[1], m[2] || "");
    return fd;
  }
  const draft = await form('name="vat_rate"');
  for (const [key, val] of Object.entries({
    vat_rate: "21",
    delivery_text: "December",
    customer_name: "InvoiceTest",
    invoice_number: "legacy-7",
  }))
    draft.set(key, val);
  await submit(url, draft);
  assert.ok((await get("/factuur")).includes("CONCEPT"));
  await post(await form('name="kind" value="invoice"'), "number");
  draft.set("invoice_number", "TEST-1");
  await submit(url, draft);
  const removeDraft = await form("Verwijderen</button>");
  assert.deepEqual(
    [...removeDraft.keys()].filter((k) => !k.startsWith("$")),
    ["job_id"],
  );
  const stale = await form('name="kind" value="invoice"');
  const edit = db.prepare(
    "UPDATE service_job_items SET label=? WHERE job_id=?",
  );
  edit.run("UpdatedLabor", job);
  async function post(data, expected) {
    const result = await submit(url, data);
    assert.match(
      result.headers.get("location") || "",
      new RegExp("posting=" + expected),
    );
  }
  await post(stale, "stale");
  await post(await form('name="kind" value="invoice"'), "ok");
  await submit(url, removeDraft);
  assert.ok(db.prepare("SELECT 1 FROM invoices WHERE job_id=?").get(job));
  const original = read(job);
  assert.equal(original.delivery_text, "December");
  assert.equal(original.gross_cents, 1271);
  // Strip script elements rather than cutting at the first one: Next.js emits
  // inline hydration/preset scripts right after <body> (issue #24 theme boot),
  // so "everything before the first <script" no longer contains the page content.
  const print = async () =>
    (await get("/factuur")).split("<body")[1].replace(/<script\b[\s\S]*?(?:<\/script>|\/>)/g, "");
  const before = await print();
  assert.ok(before.includes("UpdatedLabor") && before.includes("12,71"));
  edit.run("ChangedAgain", job);
  assert.equal(await print(), before);
  await post(await form('name="kind" value="credit"'), "ok");
  assert.equal(read(job, "credit").gross_cents, -1271);
  assert.equal(await print(), before);
  assert.ok((await get("/factuur?credit=1")).includes("-12,71"));
  assert.throws(() =>
    db.prepare("DELETE FROM invoices WHERE job_id=?").run(job),
  );
  assert.throws(() =>
    db.prepare("DELETE FROM service_jobs WHERE id=?").run(job),
  );
  console.log(
    "PASS fresh schema, legacy import, admin issuance, immutable reprint and credit",
  );
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, "exit");
  }
  db?.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}
