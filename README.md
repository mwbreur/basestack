# BaseStack — MotoSchurink

Een complete, zelfdragende webapplicatie voor een motordealer & workshop (MotoSchurink):
openbare site + admin-paneel + factureren, één proces, één SQLite-bestand. Gebouwd zodat
de eigenaar **zelf** alles kan beheren — zonder code aan te raken en zonder externe services.

## Use cases (wat is het goed voor?)

| Situatie | Wat je doet |
|---|---|
| Klant belt: "mijn motor is kapot" | Admin → Service: object aanmaken, onderdelen uit de catalogus toevoegen, factuur printen (.nl-verplichtingen ingebouwd) |
| Onderdeel binnen / prijs wijzigt | Admin → Voorraad: CRUD met foto's, status en prijzen; openbare voorraadpage volgt direct |
| Inkoopverzoek binnen | Admin → Inkoop-inbox: verzoeken goed-afkeuren, voorraad bijwerken |
| Website eigendomNaam/telefoon/adres wijzigt | Admin → Website-instellingen: alles live (nav, footer, contact, afspraak, factuurheader) — geen rebuild nodig |
| Nieuwe eigenaar moet inloggen | Admin → Gebruikers: password + WebAuthn passkey |
| KvK- en BTW-nummer wijzigen | Website-instellingen → Contact & adres; direct zichtbaar in footer + op nieuwe facturen |

## Opties (alles runtime instelbaar via /admin/settings)

- **Contact & adres** — e-mail, telefoon, WhatsApp, physical address (niet-postbus per .nl-regels), KvK-nummer, BTW-id
- **Social media** — TikTok/Facebook/YouTube/Instagram links (footer + contactpagina)
- **Huisstijl** — website naam, logo, favicon, banner-upload; factuur-logo volgt de branding-instelling (fallback: public/logo.jpeg)
- **Websitekleuren** — vier kleur-variabelen (volt/ink/panel/edge) als CSS custom properties
- **Per-factuur overrides** — verkopergegevens, KvK/BTW, IBAN, betalingstermijnen, referentie, klantdata; per factuur opgeslagen, valt terug op de globale instellingen
- **Auth** — eigenaar/wachtwoord login + optionele WebAuthn passkeys (`@simplewebauthn/server`)

## Stack

- **Next.js 15** (App Router, TypeScript) — server components + server actions, geen externe API's nodig
- **SQLite** via `better-sqlite3` (WAL) — één bestand: `data/motoschurink.db` (seed: `npm run seed`)
- **Auth**: stateless HS256 cookies (jose) + WebAuthn passkeys
- **Foto's**: `sharp` (resizes opslaan naar `uploads/`, geserveerd via `/api/media/...`)
- **Tailwind v4** — mobile-first donker thema; onderkant-tabbar op mobiel

**Release:** v0.0.1 (2026-12-23) — [release notes](https://github.com/mwbreur/basestack/releases/tag/v0.0.1) · [CHANGELOG.md](./CHANGELOG.md)

## Quickstart

**Never installed Node before?** Follow **[INSTALL.md](./INSTALL.md)** — it walks you through from empty terminal to a running site, one command at a time.
**Putting it on a server?** Read **[DEPLOY.md](./DEPLOY.md)** — step-by-step for both "I have a hosting company" and "I already have a server", incl. running behind an existing webserver on a sub-path (`BASE_PATH`).

```bash
npm install          # dependencies (Node v20–v24 LTS; v25+/v26 heeft nog geen prebuilt better-sqlite3)
npm run seed         # demo-data: eigenaar-login + 5 moto's (idempotent)
npm run dev          # development op http://localhost:3000
npm run build        # productiebuild
npm start             # productiebuild draaien
```

Login: `eigenaar` / `demo1234` (na seed).

## Factureren (.nl-verplichtingen)

Factuur = printbare pagina met totalen uit de gekoppelde werkorder. **Let op:** issued invoices
are not yet immutable snapshots; changing job items can affect a later reprint. Do not treat this
as an immutable accounting archive until the invoice snapshot lifecycle is implemented (see
[issue #21](https://github.com/mwbreur/basestack/issues/21)). VAT (21/9/0%) and required seller,
customer, registration, payment and reference fields are configurable per invoice or inherited
from Website-instellingen.

## Beveiliging

- Cookies: HS256 signature, HttpOnly, SameSite=Lax; passkeys via WebAuthn
- Uploads: gevalideerd op mime-type + dimensies before store
- Elke mutating server-action roept zelf `requireAdmin()` aan — defense-in-depth, niet alleen de layout-guard
- Rate limiting per account (geen spoofable `x-forwarded-for`); lockout-status (failed count, locked_until) overleeft herstarts in SQLite
- Secret scanning + dependabot advisories op de default branch bewaakt (overrides in package.json dwingen gepatchte postcss/sharp af)
