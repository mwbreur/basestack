# Architecture

BaseStack runs as a **single Node.js process** with **one SQLite database file** (`data/motoschurink.db`, WAL mode) and local resized media storage (`uploads/`). No managed databases or external SaaS services are required.

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | **Next.js 16** (App Router, Server Components, Server Actions) + **React 19** + **TypeScript 5.9** |
| Server | Custom **`server.mjs`** enforcing trusted-proxy socket peer validation (`lib/client-address.mjs`) |
| Database | **SQLite** via `better-sqlite3` (WAL mode) at `data/motoschurink.db` |
| Styling | **Tailwind CSS v4** with 4 runtime CSS custom properties (`volt`, `ink`, `panel`, `edge`) |
| Auth | Stateless **HS256** cookies (`jose`, `HttpOnly`, `SameSite=Lax`) + **WebAuthn** (`@simplewebauthn/server`) |
| Media | **`sharp`** (MIME + dimension validation, resized to `uploads/`, served via `/api/media/...`) |

## Request Flow

1. Optional reverse proxy forwards requests (root or `BASE_PATH` sub-path) to `server.mjs`.
2. `server.mjs` validates the socket peer against `BASESTACK_TRUSTED_PROXY` before honoring forwarded client IP headers.
3. `proxy.ts` (formerly `middleware.ts`) enforces the `50mb` upload body cap and self-heals doubled `BASE_PATH` prefix requests (`307`).
4. Public routes (`/`, `/motoren`, `/inkoop`, `/onderhoud`, `/contact`, `/over`, `/privacy`, `/voorwaarden`) run shared abuse controls (`lib/abuse.ts`).
5. Admin routes (`/admin/*`) enforce session auth via `requireAdmin()` inside every mutating server action (defense-in-depth).

## Runtime Configuration (No Rebuild Needed)

Everything editable under `/admin/settings` is persisted in SQLite and applied live across navigation, footer, contact forms, and newly issued invoices:
- Contact details & physical address (KvK, BTW, IBAN)
- Social media links (TikTok, Facebook, YouTube, Instagram)
- Branding (site name, logo, favicon, banner)
- Theme colors (`volt`, `ink`, `panel`, `edge`)
