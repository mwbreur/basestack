# Security & Abuse Controls

## Authentication & Session Safety
- **HS256 stateless cookies** (`jose`) marked `HttpOnly` and `SameSite=Lax`.
- **Defense-in-depth guards** — every mutating server action calls `requireAdmin()` directly instead of relying solely on the `/admin` layout guard.
- **Exact single-count failed login lockout** — durable lockout state (`failed count`, `locked_until`) lives in SQLite and survives restarts.
- **SQLite-persisted WebAuthn passkeys** — ceremony-keyed, atomic consume-once challenges with expiry (replacing in-memory `globalThis` Maps).

## Public Form Protection (`lib/abuse.ts`)
All public forms (`contact`, `inkoop`, `nieuwsbrief`) share:
- Honeypot detection
- Duplicate submission fingerprinting
- **Per-client HMAC rate-limit buckets** keyed by the installation secret (`data/.secret`, never tracked in git)
- **Trusted socket peer enforcement** — `lib/client-address.mjs` honors forwarded IP headers **only** when the connecting peer matches `BASESTACK_TRUSTED_PROXY`
- **Form-wide circuit breaker ceilings** — generous `10×` per-client cap to stop distributed floods without starving normal visitors

## Uploads & Dependencies
- Images are checked for MIME type and dimensions via `sharp` before storage.
- Server Action and middleware upload body cap raised to `50mb` to support multi-photo trade-in requests.
- `package.json` overrides pin patched versions of `postcss` and `sharp`.
