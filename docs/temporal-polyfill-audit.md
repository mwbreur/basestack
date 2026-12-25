# @js-temporal/polyfill audit (issue #74) — 2026-12-25

**Verdict: KEEP.** The dependency is actively used on both the client and server paths:

| Call site | Import | Why the polyfill is required |
|---|---|---|
| `app/admin/(app)/afspraken/Planner.tsx` | `import { Temporal } from "@js-temporal/polyfill"` (line 2) | Client component — browsers without native Temporal (Firefox stable at audit time) need the polyfill for `Temporal.Now.plainDateISO(zone)` and `Temporal.PlainDate.from(date)` (lines 132–135). |
| `lib/slots.mjs` | `import { Temporal } from "@js-temporal/polyfill"` (line 1) | Server-side slot maths — `Temporal.Instant.fromEpochMilliseconds(now)` etc. Node 22 LTS (the CI/test runtime, v22.22.1) still gates native Temporal behind a V8 flag, so the polyfill is the supported-API path. |

Supported-runtime matrix rationale:
- **Node 22 LTS** (test/CI target): no unflagged native `Temporal` → polyfill needed server-side.
- **Firefox stable**: no native `Temporal` at audit time → polyfill needed client-side.
- Chrome ≥137 / Safari ≥17.4 have native support, but the polyfill is a no-op cost there and guarantees identical semantics.

**Replacement policy:** remove the dependency only when BOTH (a) Node LTS ships unflagged Temporal AND (b) Firefox ships native support — then re-run the full regression suite (`npm test`) before dropping it from `package.json` via `npm uninstall` (no manual lockfile edits). Do not replace with a native-Timeline shim before that; see issue #74 acceptance criteria.

**Dead-dependency guard:** `scripts/check-unused-deps.mjs` fails if a production dependency has zero imports across tracked sources — run it in dependency reviews (it is wired into the CI workflow's audit step) so dead runtime packages cannot accumulate silently.