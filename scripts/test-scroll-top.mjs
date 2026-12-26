#!/usr/bin/env node
// Regression guard for the marquee-nav scroll bug (owner report 2026-12-26): App Router preserves
// scrollY across client-side <Link> navigations, so clicking a bike in the home marquee while scrolled
// opened /motoren/<slug> already mid-page — the hero photo top sat hidden under the sticky header.
// Fix: components/ScrollToTop.tsx (route-change → scrollTo(0,0), hash targets exempt) mounted in
// app/layout.tsx before {children}. Pure source wiring check — no server, no /tmp state, no .ts import
// (so no ts-register re-exec needed; deterministic on every node version).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");

// 1. the component exists and does the right thing
const st = read("components/ScrollToTop.tsx");
assert.ok(st.includes('"use client"'), "ScrollToTop is a client component");
assert.match(st, /usePathname/, "ScrollToTop tracks the pathname");
assert.match(st, /window\.scrollTo\(0,\s*0\)/, "ScrollToTop resets scroll on route change");
assert.match(st, /location\.hash/, "ScrollToTop exempts in-page hash targets (#section anchors keep working)");

// 2. the root layout mounts it (unmounted = dead code = bug returns)
const layout = read("app/layout.tsx");
assert.match(layout, /import ScrollToTop from "@\/components\/ScrollToTop"/, "layout imports ScrollToTop");
const iMount = layout.indexOf("<ScrollToTop />");
const iChildren = layout.indexOf("{children}");
assert.ok(iMount >= 0, "layout renders <ScrollToTop />");
assert.ok(iMount < iChildren, "ScrollToTop mounts before page content");

console.log("PASS: scroll-to-top wiring intact (component + hash guard + layout mount)");