// Issue #74 guard: every production dependency must be imported somewhere in
// tracked source (app/, components/, lib/, scripts/, server actions included).
// Dev-dependencies and Next.js-internal packages are exempt. Fails on dead
// runtime packages so they cannot accumulate silently between audits.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const exempt = /^next$|^react(-dom)?$|^typescript$|^tailwindcss$|^postcss|^@tailwindcss/;

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!/node_modules|\.next|\.git|data/.test(e.name)) walk(p, out); }
    else if (/\.(tsx?|mjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

const sources = walk(join(root, "app")).concat(walk(join(root, "components")), walk(join(root, "lib")), walk(join(root, "scripts")));
const corpus = sources.map((f) => readFileSync(f, "utf8")).join("\n");
const dead = [];
for (const dep of Object.keys(pkg.dependencies || {})) {
  if (exempt.test(dep)) continue;
  // static import, require(), or dynamic import() (lib/auth.ts lazy-loads webauthn)
  const esc = dep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`from ["']${esc}["']|require\\(["']${esc}["']\\)|import\\(["']${esc}["']\\)`);
  if (!re.test(corpus)) dead.push(dep);
}
if (dead.length) { console.error("❌ unused dependencies found:", dead); process.exit(1); }
console.log("unused-deps check: all dependencies imported at least once ✓");
