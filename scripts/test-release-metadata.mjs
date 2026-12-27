// Issue #106: the README release badge, package.json version and the latest CHANGELOG
// release heading must all agree — git tag + GitHub release stay authoritative (see the
// CHANGELOG header policy, issue #71); this check only catches silent DRIFT between the
// three files so a stale badge can never ship unnoticed. Pure file reads: hermetic, no
// server, safe standalone AND under scripts/run-regressions.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");

const latest = (changelog.match(/^## \[v?(\d+\.\d+\.\d+)\]/m) || [])[1];
assert.ok(latest, `CHANGELOG must have a '## [vX.Y.Z]' release heading (got none)`);

assert.equal(pkg.version, latest, `package.json (${pkg.version}) must match the latest CHANGELOG release (${latest})`);

const badge = readme.match(/badge\/release-v(\d+\.\d+\.\d+)-/);
assert.ok(badge, "README must carry a shields.io release badge (badge/release-vX.Y.Z-)");
assert.equal(badge[1], latest, `README release badge (v${badge[1]}) must match the latest CHANGELOG release (${latest})`);

console.log(`test-release-metadata: ALL GOOD (package.json + README badge + CHANGELOG agree on v${latest})`);