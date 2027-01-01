# Security Policy

BaseStack handles owner authentication (password + WebAuthn passkeys), customer data and
immutable invoicing, so security reports are taken seriously — and they should not be filed
as public issues, where an auth or invoicing flaw would be visible to everyone before a fix
exists.

## Reporting a vulnerability

Please report privately through GitHub:

1. Go to the repository's **Security** tab.
2. Choose **Report a vulnerability** (GitHub private vulnerability reporting):
   <https://github.com/mwbreur/basestack/security/advisories/new>

If that button is not available, open a regular issue that says only "I have a security
report — please enable private vulnerability reporting or tell me where to send it", without
any technical details, and wait for a private channel.

Please include:

- the BaseStack version or commit, and how it is deployed (Docker, VPS, reverse proxy, `BASE_PATH`);
- a clear description of the issue and its impact;
- steps to reproduce, ideally against your own test install;
- any relevant logs with secrets, passwords, session cookies and customer data removed.

Please do **not**:

- test against other people's installations, or access, change or download anyone else's data;
- use a report to extract customer, invoice or credential data beyond the minimum needed to
  prove the issue on your own install;
- disclose the issue publicly before a fix is available (coordinated disclosure).

## Supported versions

| Version | Supported |
|---|---|
| Latest release (currently `v0.0.16`) and `main` | ✅ |
| Older releases | ❌ — please upgrade first, then re-check |

BaseStack is self-hosted: fixes land on `main` and in a new release tag; there are no
backported patches for old versions.

## Scope

In scope, for example:

- authentication and session handling (password login, lockout, passkeys/WebAuthn, cookies);
- authorization — reaching admin functions or data without being signed in as an admin;
- invoicing integrity — changing, deleting or renumbering an issued invoice or credit note;
- exposure of customer data, private purchase prices/costs, or uploaded files;
- upload handling, SSRF/trusted-proxy handling, and the public form abuse controls.

Out of scope:

- misconfiguration of your own deployment (for example exposing an HTTP-only admin login to
  the internet, or ignoring the TLS/`COOKIE_SECURE` guidance in [DEPLOY.md](./DEPLOY.md));
- the seeded demo data on a local evaluation install — always set your own owner password
  with `scripts/setpassword.mjs` before putting an install online;
- vulnerabilities in third-party dependencies that are already public (Dependabot tracks
  those), unless BaseStack uses the dependency in a way that makes it exploitable here;
- volumetric denial of service, social engineering, or physical access.

## What to expect

BaseStack is maintained by a hobbyist in spare time, so timelines are best-effort rather
than contractual:

- acknowledgement of a private report within about **7 days**;
- an initial assessment (confirmed / not confirmed / needs more info) after that;
- fixes prioritised by severity, with a new release and a CHANGELOG entry once a fix ships;
- credit in the release notes if you would like it.

There is no bug-bounty programme.
