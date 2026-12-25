# Dutch and English localization rollout

This document records the implementation approach for issues [#40](https://github.com/mwbreur/basestack/issues/40), [#41](https://github.com/mwbreur/basestack/issues/41), and [#42](https://github.com/mwbreur/basestack/issues/42).

The public website and private back office are separate language contexts. A visitor changing the public language must never change an administrator's interface, and one administrator changing their language must never affect another administrator.

## 1. Supported locales and defaults

- Initial locales: `nl` and `en`.
- Default locale for existing links and first-time visitors: `nl`.
- Do not infer language from precise geolocation.
- Persist public preference in a visitor cookie.
- Persist admin preference per authenticated user in the users table.

## 2. Public routing

The current public application uses the Next.js App Router under `app/(public)`; route groups do not appear in the URL. Existing public routes include the homepage, motorcycle inventory and detail pages, trade-in, maintenance, news, about/contact and legal pages.

The preferred end state is locale-aware public routing with explicit locale prefixes:

- `/nl` and `/en`
- `/nl/motoren` and `/en/motorcycles`
- `/nl/inkoop` and `/en/sell-or-trade-in`
- `/nl/onderhoud` and `/en/services`
- `/nl/contact` and `/en/contact`

Before moving routes, inventory every current public URL and its inbound links. Preserve old unprefixed URLs with permanent redirects or compatible routing so bookmarks, QR codes and search results do not break. Language switching should resolve the equivalent page, not send every visitor back to the homepage.

Use one typed translation source for fixed interface copy. Avoid scattered `locale === "en"` ternaries and avoid duplicating the full application into separate Dutch and English page trees.

## 3. Public content

UI labels and business-authored content are different concerns.

- Translate fixed navigation, labels, buttons, form validation, empty states, cookie notices, accessibility labels and system messages in the locale dictionaries.
- Store shop-managed translations for motorcycle descriptions, news, services, promotional copy, FAQs and testimonials as locale-specific content associated with the existing record.
- Migrate current single-language content as Dutch without deleting or rewriting any existing text.
- Define a visible, consistent fallback when an English translation is missing. Do not silently label Dutch copy as English.
- Machine translation may be offered as an unpublished draft later, but must never auto-publish; the owner reviews it.
- Legal content needs an explicit authoritative-language designation and review status.

Do not duplicate inventory records simply to store translations. Keep identifiers, prices, stock state, photos and other factual data shared across locales.

## 4. Independent back-office language

The admin remains under the existing `/admin` route and is not placed under public locale prefixes.

- Add an `admin_locale` column to the existing SQLite `users` table with an idempotent migration.
- Existing users default to `nl`.
- Read and update the preference only for the authenticated user; do not accept a username or user ID from an untrusted form field as the identity being changed.
- Add a selector in the admin shell.
- Translate all admin screens, including inventory, trade-in inbox, appointments, service/jobs, invoices, news, terms, opening hours and website settings.
- Keep stored business data and customer-submitted text unchanged; only the admin interface chrome and system messages are localized.

## 5. Formatting and metadata

- Use locale-aware date, number and currency formatting, while keeping the shop's configured business currency and stored monetary values unchanged.
- Set the document `lang` attribute correctly.
- Add locale-specific titles and descriptions, canonical URLs and reciprocal `hreflang` links.
- Generate social sharing metadata for each locale.
- Ensure structured business data uses the same verified business facts in both languages.
- Do not fabricate translated product claims, ratings, prices or opening hours.

## 6. Suggested delivery sequence

1. **Foundation and route inventory** — typed locale definitions, dictionaries, URL map, fallback rules and regression tests.
2. **Public interface localization** — locale routing and language switcher across all public pages.
3. **Admin localization** — per-user preference and complete admin interface translation.
4. **Editable bilingual content** — additive SQLite schema, admin editors and translation status.
5. **SEO, accessibility and release QA** — metadata, old-link redirects, keyboard/mobile checks and missing-translation audit.

Keep each phase in a separately reviewable pull request where practical. Do not ship a language selector until the destination routes actually exist; do not present a page as English while important customer-facing content remains untranslated.

## 7. Release acceptance checklist

- [ ] Existing Dutch URLs continue to work or redirect without losing the destination page.
- [ ] Visitors can switch language on desktop and mobile and the choice persists.
- [ ] Public language preference is independent of admin preference.
- [ ] Two administrator accounts can use different interface languages simultaneously.
- [ ] Existing user, inventory, news, appointment, invoice and settings data survive migrations unchanged.
- [ ] No mixed-language navigation, validation, status or accessibility strings remain.
- [ ] Missing content translations follow the documented fallback and are visible to administrators.
- [ ] Legal translations show their review/authority status.
- [ ] Locale metadata, canonical and `hreflang` references are correct.
- [ ] Regression tests cover routing, language switching, preference isolation, migration and fallback.

## Decision record — public locale URLs and SEO (issue #62)

**Decision: cookie-based language on a single URL tree is the deliberate design; per-locale crawlable URLs are NOT adopted.**

- The public site serves one URL tree; the visitor language is chosen by cookie and applied at render time (`lib/public-i18n.ts`). There are no `/nl/...` or `/en/...` prefixes, so there are no distinct locale URLs for `hreflang`/canonical pairs to point at — emitting them would be misleading, not corrective.
- Consequence (accepted trade-off): search engines index the Dutch default; English visitors get the English variant through the cookie, which is not independently crawlable. For a single-market dealer site (NL content, NL customers) this is the intended cost of avoiding a full i18n routing layer.
- If per-locale URLs are ever required, the upgrade path is: locale-prefixed routing (e.g. Next.js middleware rewriting `/en/*` to the same page components with `lang=en`), then reciprocal `hreflang` + self-referencing canonicals per locale, then old-link redirects (§7 first checklist item).
- Admin back-office language is a per-account preference (`lib/admin-i18n.ts`, stored per user) and is fully independent from the public cookie — the two never share state (verified by `scripts/test-adminlang.mjs` and the isolation assertions in that script).
