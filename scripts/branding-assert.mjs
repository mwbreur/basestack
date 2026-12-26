// Unit-level assertions for brandParts() — the pure split feeding BrandLogo.
// Invoked by test-branding.mjs as a child process (ts-register loads the TS lib).
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { register } from "node:module";

register("./ts-hook.mjs", import.meta.url);
const root = process.argv[2];
const { brandParts } = await import(pathToFileURL(path.join(root, "lib/site.ts")).href);

assert.deepEqual(brandParts(""), { head: "", accent: "" }, "empty name stays empty");
assert.deepEqual(brandParts("   "), { head: "", accent: "" }, "whitespace-only name is trimmed to empty");
assert.deepEqual(brandParts("Lego"), { head: "Lego", accent: "" }, "single word renders whole, no accent split");
assert.deepEqual(brandParts("MotoSchurink"), { head: "Moto", accent: "Schurink" }, "camelCase splits at the case boundary");
assert.deepEqual(brandParts("Moto Schurink"), { head: "Moto ", accent: "Schurink" }, "space split keeps the space in the head so rendering is unchanged");
assert.deepEqual(brandParts("  Lego Store  "), { head: "Lego ", accent: "Store" }, "trim then split at last space");
assert.deepEqual(brandParts("LEGO"), { head: "LEGO", accent: "" }, "all-caps single token stays whole");

console.log("ALL GOOD");