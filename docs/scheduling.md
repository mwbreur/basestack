# Workshop Scheduling

Added in `v0.0.2` (PR #31 / issue #29), BaseStack's appointment system (`/admin/afspraken`) supports real-world workshop scheduling without external calendar SaaS.

## Capabilities

- **Configurable service types** — define durations, buffers, and per-service intake questions.
- **Capacity checks** — prevents overbooking overlapping slots.
- **Quarter-hour slots in `Europe/Amsterdam`** — DST-safe scheduling using `@js-temporal/polyfill`.
- **Cancellation releases capacity** — cancelled bookings immediately free their slot window.
- **Optional reminder emails** — handled by `scripts/appointment-mail.mjs`.

## Verification

Scheduling behavior is covered by `scripts/test-scheduling.mjs` in the automated CI regression suite.
