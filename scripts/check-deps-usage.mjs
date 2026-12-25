#!/usr/bin/env node
/**
 * Dependency-usage check (issue #74) — flags production dependencies that no tracked
 * source file references, so dead runtime packages can't accumulate silently.
 *
 * Usage: node scripts/check-deps-usage.mjs   (exits 1 when unused deps are found)
 *
 * A dependency counts as "used" when its package name appears in at least one tracked
 * source/config file outside the manifests themselves. Framework packages that are
 * resolved by tooling (next/react/react-dom/...) always appear in app or config code,
 * so the name-scan is sufficient for this repo's size; the monthly audit workflow
 * (.github/workflows/deps-audit.yml) runs this after `npm ci`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const deps = Object.keys(pkg.dependencies ?? {});

// Every tracked file except the manifests and generated dirs is a candidate reference source.
const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !/^package(-lock)?\.json$/.test(f) && !f.startsWith("node_modules/") && !f.startsWith(".next/"));

const corpus = files
  .map((f) => { try { return fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { return ""; } })
  .join("\n");

const unused = deps.filter((d) => !corpus.includes(d));
if (unused.length) {
  console.error("check-deps-usage: unused production dependencies:\n" + unused.map((d) => "  - " + d).join("\n"));
  console.error("Remove with `npm uninstall " + unused.join(" ") + "` or reference them from source.");
  process.exit(1);
}
console.log(`check-deps-usage: all ${deps.length} production dependencies are referenced from tracked sources.`);
