#!/usr/bin/env node
/**
 * Regression checks for issue #9 (shared abuse-control layer) and issue #20 (per-client throttling).
 *
 * Usage (from the repo root, with the app running):
 *   node scripts/test-form-throttle.mjs            # BASE defaults to the live sub-path deploy
 *
 * Discovery: server-action ids are read from two sources and then verified BY EFFECT —
 * a candidate id only becomes "the" action if posting marker-tagged data creates the
 * expected row (appointments / newsletter_subscribers / inkoop_requests). Wrong ids are
 * side-effect-free; everything is cleaned up afterwards so the run leaves no trace.
 *
 * Window accounting is deterministic. Since issue #20, lib/abuse.ts keys buckets PER CLIENT:
 * the caller identity (x-real-ip > a shared loopback
 * bucket for headerless callers) is hashed into a client_key column of form_throttle(scope,
 * client_key, window_start, count), and decision+increment run in one SQLite transaction. The
 * script's own requests send no forwarding headers, so they land in the shared loopback bucket
 * exactly as under the old per-scope contract — every existing burst assertion is unchanged.
 * The final two check groups inject x-real-ip values to verify that separate clients get
 * separate buckets (isolation) and that decision+increment is atomic under concurrency (no
 * over-admission in a parallel burst).
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE ?? "http://localhost:3001/unsloth/basestack";
const MARK = "ABUSE-" + Math.random().toString(36).slice(2, 8).toUpperCase();
const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db")));

const like = `%${MARK.toLowerCase()}%`;
const counts = {
  contact: () => db.prepare("SELECT COUNT(*) c FROM appointments WHERE email LIKE ?").get(like).c,
  newsletter: () => db.prepare("SELECT COUNT(*) c FROM newsletter_subscribers WHERE email LIKE ?").get(like).c,
  inkoop: () => db.prepare("SELECT COUNT(*) c FROM inkoop_requests WHERE email LIKE ?").get(like).c,
};
const distinctEmail = (tag) => `${MARK.toLowerCase()}+${tag}-${Math.random().toString(36).slice(2, 8)}@probe.invalid`;

let failures = 0;
const check = (name, cond) => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; };

/**
 * Candidate action ids for a page. These forms are JS-only (no $ACTION_ID_ hidden
 * inputs in SSR HTML), so ids come from the build output, not the served HTML:
 * - Next ≤15 (webpack): hex strings in the compiled route chunk .next/server/<routeKey>.js
 * - Next 16+ (Turbopack): the per-route registry .next/server/<routeKey>/server-reference-manifest.json,
 *   whose "node" keys ARE the action ids (values carry exportedName + source filename).
 * Every candidate is still verified BY EFFECT before it counts.
 */
function candidateIds(routeKey) {
  const ids = new Set();
  // Next 16+ / Turbopack: authoritative registry; routeKey maps to a directory because
  // its "/" separators are literal path segments. Absent on older builds → fallback below.
  try {
    const reg = JSON.parse(fs.readFileSync(path.join(".next", "server", routeKey, "server-reference-manifest.json"), "utf8"));
    for (const id of Object.keys(reg.node ?? {})) ids.add(id);
  } catch { /* absent under webpack-era builds — covered below */ }
  // webpack-era layout (Next ≤15): one compiled file per route at .next/server/<routeKey>.js
  try {
    const src = fs.readFileSync(path.join(".next", "server", routeKey + ".js"), "utf8");
    for (const m of src.matchAll(/[a-f0-9]{32,64}/g)) ids.add(m[0]);
  } catch { /* absent — nothing to probe */ }
  return [...ids];
}

/**
 * POST exactly like a JS-enabled browser form submission: Next's own compiled flight
 * client encodes the FormData argument, sent as multipart with the Next-Action header.
 * (urlencoded bodies with a next-action header 404; plain fields without encodeReply
 * decode to strings, not FormData — this is the one shape that reaches actions verbatim.)
 */
const flight = await import("next/dist/compiled/react-server-dom-turbopack/client.node.js");
async function postAction(page, id, formData, extraHeaders = {}) {
  const body = await flight.encodeReply([formData], { temporaryReferences: new Map() });
  const res = await fetch(`${BASE}${page}`, {
    method: "POST",
    headers: { "Next-Action": id, ...extraHeaders }, // no extraHeaders → headerless caller (shared loopback bucket), as before
    body, // FormData -> multipart; string -> text body
  });
  return { status: res.status, text: await res.text() };
}

/**
 * Find the action id for `page` by probing candidates with marker-tagged data and
 * checking the expected table gained exactly one row (effect-verified discovery).
 */
async function findAction(page, routeKey, tableCount, buildFormData) {
  const ids = candidateIds(routeKey);
  for (const id of ids) {
    const before = tableCount();
    const res = await postAction(page, id, buildFormData(id));
    if (res.status === 200 && !res.text.includes("error") && tableCount() === before + 1) return id;
  }
  return null;
}

/** best-effort cleanup so a failed run doesn't leave marker-tagged rows or throttle state behind */
function cleanup() {
  db.prepare("DELETE FROM appointments WHERE email LIKE ?").run(like);
  db.prepare("DELETE FROM newsletter_subscribers WHERE email LIKE ?").run(like);
  db.prepare("DELETE FROM inkoop_requests WHERE email LIKE ?").run(like);
  db.prepare("DELETE FROM form_throttle WHERE scope IN ('contact','nieuwsbrief','inkoop')").run();
}

/** current throttle hits for a scope (0 when no row yet) — exact slot accounting */
function throttleHits(scope) {
  const row = db.prepare("SELECT count FROM form_throttle WHERE scope = ?").get(scope);
  return row ? row.count : 0;
}
const CAPS = { contact: 5, newsletter: 10, inkoop: 3 }; // per-window caps configured in the actions

// --------------------------------------------------------------- contact / appointment
{
  const page = "/contact";
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate()+15-monday.getUTCDay());
  const bookingDate = monday.toISOString().slice(0,10);
  const okId = await findAction(page, "app/(public)/contact/page", counts.contact, (id) => {
    const fd = new FormData();
    fd.set("name", "Probe User");
    fd.set("phone", "+31 6 00000000");
    fd.set("email", distinctEmail("probe"));
    fd.set("date", bookingDate);
    fd.set("time", "10:00");
    fd.set("service", "Onderhoudsbeurt");
    fd.set("message", "probe " + MARK);
    return fd;
  });
  check("contact action is discoverable and effect-verified", okId !== null);

  if (okId) {
    // A. honeypot: filled trap field → success reported, nothing written, no throttle slot consumed
    const beforeTrap = counts.contact();
    const trapFd = new FormData();
    trapFd.set("name", "Bot Trap");
    trapFd.set("phone", "+31 6 99999999");
    trapFd.set("email", "trap-" + MARK.toLowerCase() + "@probe.invalid");
    trapFd.set("date", "2030-01-16");
    trapFd.set("time", "23:50");
    trapFd.set("service", "Trap service");
    trapFd.set("message", "I am a bot");
    trapFd.set("website", "https://spam.example.test"); // bots fill the hidden field
    const trapRes = await postAction(page, okId, trapFd);
    check("honeypot reports success but writes nothing", trapRes.status === 200 && counts.contact() === beforeTrap);

    // B. exact-duplicate retry within the dedup window is idempotent (one row, two calls)
    const dupFd = new FormData();
    const dupEmail = MARK.toLowerCase() + "-dup@probe.invalid";
    dupFd.set("name", "First Name");
    dupFd.set("phone", "+31 6 12345678");
    dupFd.set("email", dupEmail);
    dupFd.set("date", bookingDate);
    dupFd.set("time", "14:00");
    dupFd.set("service", "Onderhoudsbeurt");
    dupFd.set("message", "unique message " + MARK);
    await postAction(page, okId, dupFd);
    const dup2 = await postAction(page, okId, dupFd); // exact retry — deduped, no second row
    check("duplicate sends are idempotent", dup2.status === 200 && counts.contact() === beforeTrap + 1);

    // C. burst of distinct submissions: whatever slots remain in the window accept, the rest get a clear retry response
    const remaining = Math.max(0, CAPS.contact - throttleHits("contact"));
    const burstN = remaining + 3; // send 3 more than remain so the tail is denied
    const burst = await Promise.all(Array.from({ length: burstN }, (_, i) => {
      const fd = new FormData();
      fd.set("name", "Burst User");
      fd.set("phone", "+31 6 12345678");
      fd.set("email", distinctEmail("burst"));
      fd.set("date", bookingDate);
      fd.set("time", ["11:00", "12:00", "13:00", "15:00", "16:00"][i]);
      fd.set("service", "Onderhoudsbeurt");
      fd.set("message", "burst probe " + MARK);
      return postAction(page, okId, fd);
    }));
    const accepted = burst.filter((r) => r.status === 200 && !r.text.includes("error"));
    check(`burst fills the window exactly (${remaining} remaining slots, ${burstN} sent)`, accepted.length === Math.min(remaining, burstN));
    const denied = burst.slice(Math.min(remaining, burstN));
    check("denied writes get a clear retry response", denied.every((r) => r.text.toLowerCase().includes("te veel")));
  }

  cleanup();

  if (okId) {
    const book = (time, service = "Onderhoudsbeurt") => {
      const fd = new FormData();
      fd.set("name", "Capacity Test");
      fd.set("phone", "+31612345678");
      fd.set("email", distinctEmail("capacity"));
      fd.set("date", bookingDate);
      fd.set("time", time);
      fd.set("service", service);
      return postAction(page, okId, fd);
    };
    await book("10:00", "Unknown");
    await book("23:45");
    check("unknown services and closed times refused", counts.contact() === 0);
    const race = await Promise.all([book("10:00"), book("10:15")]);
    check("overlapping requests reserve only one place", counts.contact() === 1 &&
      race.filter(r => r.text.includes("niet beschikbaar")).length === 1);
  }
  cleanup();
}

// --------------------------------------------------------------- newsletter signup (footer on every public page)
{
  const page = ""; // the sub-path deploy serves "" — "/" gets a 308 and the action POST is lost
  const okId = await findAction(page, "app/(public)/page", counts.newsletter, (id) => {
    const fd = new FormData();
    fd.set("email", distinctEmail("nl"));
    fd.set("website", ""); // humans leave the honeypot empty
    return fd;
  });
  check("newsletter action is discoverable and effect-verified", okId !== null);

  if (okId) {
    const before = counts.newsletter(); // baseline AFTER discovery (probe consumed a slot + wrote a row)

    // subscription writes a row
    const fd = new FormData();
    fd.set("email", MARK.toLowerCase() + "-nl-subscribe@probe.invalid");
    await postAction(page, okId, fd);
    check("subscription writes a newsletter row", counts.newsletter() === before + 1);

    // exact duplicate is idempotent (UNIQUE email → no second row, no crash)
    const fd2 = new FormData();
    fd2.set("email", MARK.toLowerCase() + "-nl-subscribe@probe.invalid");
    await postAction(page, okId, fd2);
    check("duplicate subscription sends are idempotent", counts.newsletter() === before + 1);

    // honeypot trap: filled hidden field → success look, no row written, no throttle slot consumed
    const beforeTrap = counts.newsletter();
    const fdTrap = new FormData();
    fdTrap.set("email", MARK.toLowerCase() + "-nl-trap@probe.invalid");
    fdTrap.set("website", "capsaleft.com"); // whatever name bots use for it
    await postAction(page, okId, fdTrap);
    check("honeypot writes nothing", counts.newsletter() === beforeTrap);

    // burst of distinct emails: whatever slots remain accept, the rest denied
    const remaining = Math.max(0, CAPS.newsletter - throttleHits("nieuwsbrief"));
    const burstN = remaining + 2;
    const burst = await Promise.all(Array.from({ length: burstN }, () => {
      const fd = new FormData();
      fd.set("email", distinctEmail("burst"));
      return postAction(page, okId, fd);
    }));
    const accepted = burst.filter((r) => r.status === 200 && !r.text.includes("error"));
    check(`burst fills the window exactly (${remaining} remaining slots, ${burstN} sent)`, accepted.length === Math.min(remaining, burstN));
  }

  cleanup();
}

// --------------------------------------------------------------- trade-in request
{
  const page = "/inkoop";
  const okId = await findAction(page, "app/(public)/inkoop/page", counts.inkoop, (id) => {
    const fd = new FormData();
    fd.set("name", "Test Trader");
    fd.set("email", distinctEmail("it"));
    fd.set("phone", "+31 6 12345678");
    fd.set("kenteken", "TN-123-T");
    fd.set("mileage", "123456");
    fd.set("postcode", "1234 AB");
    fd.set("address", "House 2");
    fd.set("notes", "probe test " + MARK);
    return fd;
  });
  check("inkoop action is discoverable and effect-verified", okId !== null);

  if (okId) {
    const before = counts.inkoop(); // baseline AFTER discovery

    // a. exact duplicate retry within the dedup window: one record, both calls "ok"
    const dupFd = new FormData();
    dupFd.set("name", "First Name");
    dupFd.set("phone", "+31 6 12345678");
    dupFd.set("email", MARK.toLowerCase() + "-dup@probe.invalid");
    dupFd.set("kenteken", "AB-12-C");
    dupFd.set("mileage", "999999");
    dupFd.set("postcode", "1234 AB");
    dupFd.set("address", "House 2");
    dupFd.set("notes", "unique text " + MARK);
    await postAction(page, okId, dupFd);
    const dupCount = counts.inkoop();
    await postAction(page, okId, dupFd); // exact retry — deduped, still one row
    check("exact duplicate is idempotent", counts.inkoop() === before + 1 && dupCount === before + 1);

    // b. burst: whatever slots remain accept, the rest denied with a clear response
    const remaining = Math.max(0, CAPS.inkoop - throttleHits("inkoop"));
    const burstN = remaining + 2;
    const burst = await Promise.all(Array.from({ length: burstN }, () => {
      const fd = new FormData();
      fd.set("name", "Burst Trader");
      fd.set("email", distinctEmail("burst"));
      fd.set("phone", "+31 6 12345678");
      fd.set("kenteken", "TN-999-9");
      fd.set("mileage", "111111");
      fd.set("postcode", "1234 CD");
      fd.set("address", "X");
      fd.set("notes", "burst probe " + MARK);
      return postAction(page, okId, fd);
    }));
    const accepted = burst.filter((r) => r.status === 200 && !r.text.includes("error"));
    check(`burst is throttled at the window boundary (${remaining} remaining, ${burstN} sent)`, accepted.length === Math.min(remaining, burstN));
    const denied = burst.slice(Math.min(remaining, burstN));
    check("denied requests write nothing", denied.every((r) => r.status !== 200 || r.text.includes("error")));
  }

  cleanup();
}

// --------------------------------------------------------------- issue #20 — per-client keying (injected x-real-ip values)
{
  // Re-discover the inkoop action with the same effect-verified probe as every block above;
  // this script's own requests stay headerless, so all injected identity checks below are the
  // only ones that carry a x-real-ip header and get their own bucket.
  const page = "/inkoop";
  const okId = await findAction(page, "app/(public)/inkoop/page", counts.inkoop, (id) => {
    const fd = new FormData();
    fd.set("name", "Test Trader");
    fd.set("email", distinctEmail("pc"));
    fd.set("phone", "+31 6 12345678");
    fd.set("kenteken", "TN-123-T");
    fd.set("mileage", "123456");
    fd.set("postcode", "1234 AB");
    fd.set("address", "House 2");
    fd.set("notes", "probe test " + MARK);
    return fd;
  });
  check("inkoop action is discoverable for per-client checks", okId !== null);

  // Preflight: the running backend must actually implement issue #20 (per-client keying adds a
  // client_key column to form_throttle). Until it lands, the two groups below are reported as
  // SKIP instead of FAIL — they activate automatically on the next run after the backend update.
  const perClientKeyed = (() => {
    try {
      return db.prepare("PRAGMA table_info(form_throttle)").all().some((c) => c.name === "client_key");
    } catch { return false; }
  })();

  const inkoopForm = (tag) => {
    const fd = new FormData();
    fd.set("name", "Per-Client Trader");
    fd.set("email", distinctEmail(tag));
    fd.set("phone", "+31 6 12345678");
    fd.set("kenteken", "TN-" + tag.toUpperCase() + "-T");
    fd.set("mileage", "123456");
    fd.set("postcode", "1234 AB");
    fd.set("address", "House 2");
    fd.set("notes", "per-client probe " + MARK);
    return fd;
  };
  const sent = (r) => r.status === 200 && !r.text.includes("error"); // same accept criterion as the burst checks above

  if (!perClientKeyed) {
    throw Error("Missing per-client throttle schema");
  } else if (okId) {
    const cap = CAPS.inkoop; // 3 per window — small on purpose so the groups below stay quick

    // ISOLATION: two distinct x-real-ip clients each get their own bucket; exhausting
    // one client's window must not consume or block the other's allowance.
    const ipA = "203.0.113.7";
    const ipB = "203.0.113.8";
    let spoof = 0;
    const burstA = await Promise.all(Array.from({ length: cap + 2 }, () => {
      const fd = inkoopForm("iso-a");
      return postAction(page, okId, fd, {
        "x-real-ip": ipA,
        "cf-connecting-ip": "198.51.100." + (++spoof),
        "x-forwarded-for": "192.0.2." + spoof
      });
    }));
    const acceptedA = burstA.filter(sent).length;
    check(`isolated client A uses its own quota (exact cap ${cap} of ${cap + 2} sent)`, acceptedA === cap);
    // Order-independent: under a concurrent burst the server may admit any cap many —
    // which specific requests win the race is not part of the contract. What IS part of it:
    // exactly cap are admitted and every excess request gets the throttle reply (mirrors B below).
    const deniedA = burstA.filter((r) => !sent(r));
    check("isolation: A's excess requests are denied", burstA.length > acceptedA && deniedA.every((r) => r.text.toLowerCase().includes("te veel")));

    const burstB = await Promise.all(Array.from({ length: cap + 2 }, () => {
      const fd = inkoopForm("iso-b");
      return postAction(page, okId, fd, { "x-real-ip": ipB });
    }));
    const acceptedB = burstB.filter(sent).length;
    check(`isolated client B uses its own bucket (${cap}/${cap + 2} accepted), A's exhaustion does not spill over`, acceptedB === cap);
    check("isolation: denied traffic of one client is not throttled for a different client", burstB.filter((r) => !sent(r)).every((r) => r.text.toLowerCase().includes("te veel")));

    // Verified via the table itself: exactly two full per-client quota buckets exist (A's and B's) —
    // the headerless discovery probe's shared loopback bucket stays below the cap, and the form-wide
    // __global__|inkoop circuit breaker is excluded from the per-client count.
    const fullBuckets = db.prepare("SELECT COUNT(*) c FROM form_throttle WHERE scope = 'inkoop' AND client_key NOT LIKE '__global__|%' AND count >= ?").get(cap).c;
    check("one client exhausting its window does not create or consume another client's quota", fullBuckets === 2);

    // ATOMIC BURST: one client fires maxPerWindow+2 requests concurrently via Promise.all —
    // decision+increment is one transaction per call, so exactly maxPerWindow may be accepted.
    // Tag follows the iso-a/iso-b convention on purpose: the auto-generated plate
    // (TN-ISO-X-T -> stripped TNISOCR, 7 chars) must satisfy the inkoop kenteken rule
    // (/^[A-Z0-9]{2}[A-Z0-9]{2,6}$/ = max 8 stripped chars); a longer tag like "atomic"
    // yields a 9-char plate that is denied at validation before the throttle ever runs.
    const ipC = "203.0.113.9";
    const atomic = await Promise.all(Array.from({ length: cap + 2 }, () => {
      const fd = inkoopForm("iso-c");
      return postAction(page, okId, fd, { "x-real-ip": ipC });
    }));
    const acceptedC = atomic.filter(sent).length;
    check(`concurrent burst sends exactly ${cap} requests for one client (no over-admission)`, acceptedC === cap);

  }

  cleanup(); // removes the MARK-tagged probe/burst rows and resets throttle state, as every block above does
}

console.log(`${MARK} — ${failures === 0 ? "OK" : failures + " FAILURES"}`);
process.exit(failures === 0 ? 0 : 1);
