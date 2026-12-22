# MotoSchurink

Volledige webapplicatie voor een motordealer & workshop (MotoSchurink): openbare site
(dashboard, voorraad, inkoopverzoek, onderhoud, contact) en een admin- paneel met
pw-login, voorraad-CRUD (foto's, status, prijzen), inkoop-inbox en WebAuthn passkeys.

## Stack

- **Next.js 15** (App Router, TypeScript) — server components + server actions
- **SQLite** via `better-sqlite3` (WAL) — geen externe DB nodig (`data/motoschurink.db`)
- **Auth**: stateless HS256 cookies (jose) + optionele WebAuthn passkeys (`@simplewebauthn/server`)
- **Foto's**: `sharp` (resizes/opslaan naar `uploads/`)
- **Tailwind v4** — mobile-first donker thema; onderkant-tabbar op mobiel

## Quickstart

```bash
npm install          # dependencies (requires Node >= 20)
npm run seed         # demo-data: owner-login + 5 moto's (idempotent)
npm run build        productiebuild
npm start            serves op http://localhost:3000
```

Dev-server: `npm run dev`. Admin: **http://localhost:3000/admin/login** —
inloggen als `eigenaar` / `demo1234` (wijzig na deploy; zie hieronder).

## Config (alle optioneel)

| Var | Default | Waarom |
|---|---|---|
| `SESSION_SECRET` | `data/.secret` (auto-generated, persistent) | forceer een vaste secret, bv. op Vercel/Railway met ephemeral FS |
| `WEBAUTHN_RP_ID` | `localhost` | moet de apex-domain van je site zijn in productie |
| `NEXT_PUBLIC_ORIGIN` | `http://localhost:3000` | absolute URL's voor passkey-origins en e.e.a. |

## Productie-deploy

1. Zet een vaste `SESSION_SECRET` (anders draait de secret gegenereerd op de build-machine,
   wat op ephemered FS per restart verandert → users moeten opnieuw inloggen).
2. `npm run build && npm start` achter een reverse proxy (Caddy/nginx) op poort 3000.
3. `WEBAUTHN_RP_ID=jijdome.nl` en `NEXT_PUBLIC_ORIGIN=https://jijdome.nl` exporteren vóór build.
4. Data-state: `data/motoschurink.db` (+WAL/-shm), `data/.secret`, `uploads/` — alles onder
   één map; backup = die map kopieren.

## Demo-data reset

`npm run seed` is idempotent (skips bestaande rows). voor schone demo: stop de server,
verwijder `data/motoschurink.db*`, herstart + `npm run seed`.
