# Newsletter via Gmail — install guide (Nieuwsbrief)

How to make the admin newsletter (**Admin ▸ Nieuwsbrief**) actually send mail through a
Gmail account. Works with any SMTP server; Gmail is the documented default.

## 1. Create a Google app password ("app key")

Google no longer sends mail with your normal account password, and the old "less secure
apps" toggle is gone. You need an **app password**, which requires 2-Step Verification:

1. Turn on 2-Step Verification (one-time): <https://myaccount.google.com/signinoptions/two-step-verification>
2. Create the app password — **direct link:** <https://myaccount.google.com/apppasswords>
3. Google shows 16 characters, e.g. `abcd efgh ijkl mnop`. Copy it; you cannot view it again
   (you can always revoke/regenerate on that same page).

> Note: app passwords are per-Google-account and revocable at any time from the link above.
> If sending suddenly stops, regenerate there and paste the new value in the admin form.

## 2. Configure Basestack

Admin ▸ **Nieuwsbrief** ▸ section **Nieuwsbrief-e-mail (SMTP)**:

| Field | Value for Gmail |
|---|---|
| SMTP-host | `smtp.gmail.com` |
| Poort / Port | `465` (SSL — Google's recommendation; `587` STARTTLS also works) |
| Gebruikersnaam / Username | your full Gmail address, e.g. `info@motoschurink.nl` |
| App-wachtwoord / App password | the 16 characters from step 2 (spaces are fine, they get stripped-safe by SMTP AUTH base64) |
| Afzenderweergave / Sender display name | what subscribers see, e.g. `MotoSchurink` |

Press **SMTP opslaan**, then use **Testmail versturen** to send yourself a test before any
broadcast. The broadcast form automatically appends a signed unsubscribe link to every mail.

## 3. Where credentials live (and why that's OK)

The SMTP config is stored in the `settings` table row `smtp` (SQLite, inside your private
`data/` directory — never served over HTTP). It holds a **revocable app password**, not your
account password; losing the server only costs you the ability to send mail until you paste
a new app password. Backup your `data/` dir as usual (it already contains sessions + secrets).

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `AUTH failed … 535` | Wrong or revoked app password; also check 2-Step Verification is on. Regenerate at the direct link above. |
| `Timeout` / connection refused | Port blocked by host — try `587`, or check outbound SMTP rules of your provider (some VPS block port 25/465). |
| Mail lands in spam | Send from a domain you own and keep the From display name consistent; SPF/DKIM on that domain is the real fix, out of scope here. |
| Large list slow | Broadcast sends sequentially with a 15 s timeout per mail; for thousands of subscribers expect minutes. |

## Related code

- `lib/mailer.ts` — dependency-free SMTP client (SSL + STARTTLS, AUTH LOGIN)
- `lib/unsubscribe.ts` — signed unsubscribe token (HMAC-SHA256 over the session secret)
- `app/admin/(app)/nieuwsbrief/` — admin page, actions, CSV export
- `app/(public)/uitschrijven/` — public confirm-and-remove page