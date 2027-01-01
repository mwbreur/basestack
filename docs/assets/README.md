# README screenshots — capture guide (issue #129)

Real screenshots still need to be captured from a running BaseStack install.
This folder reserves the exact slots the README will use, so capturing them is
a mechanical job with no layout decisions left. **Never** replace these slots
with mock-ups, AI-generated UI, or screenshots containing real customer,
invoice, or licence-plate data — a fabricated or leaky screenshot is worse
than none. `banner.svg` in this folder is a designed graphic, not a
screenshot, and is labelled as such in its own metadata.

## Reserved slots

| File | Screen | Route | What it should show |
|---|---|---|---|
| `storefront-home.png` | Public home page | `/` | Hero, showcase marquee, open/closed status, contact CTAs |
| `storefront-inventory.png` | Public catalogue | `/motoren` | Searchable bike list with demo motorcycles and prices |
| `admin-dashboard.png` | Admin dashboard | `/admin` | At-a-glance operational overview after sign-in |
| `admin-service-invoice.png` | Service → invoice | `/admin/service` | A demo work order with parts/labor lines (no real customer) |
| `admin-appointments.png` | Appointments | `/admin/afspraken` | Configurable service types and demo bookings |

## Capture steps (seeded demo data only)

1. Use a throwaway install, never a production database:
   ```bash
   git clone https://github.com/mwbreur/basestack.git
   cd basestack
   npm ci
   npm run seed
   node scripts/setpassword.mjs eigenaar 'choose-a-unique-password'
   npm run build && npm start
   ```
   Seeding creates the owner account plus 5 demo motorcycles and demo
   enquiries/appointments — that demo data is exactly what should be visible.
2. In Admin → Settings, set a neutral demo business name (for example
   "Demo Motors") so no real dealership branding appears. Do not enter a real
   KvK/BTW/IBAN, phone number, or e-mail address.
3. Use a desktop browser window at **1440 × 900**, zoom 100%, light or dark
   theme consistently across all shots. Hide bookmarks/extensions bars.
4. Visit each route in the table above, wait for images to load, and capture
   the viewport (not the full page) so all five shots share one aspect ratio.
5. Before saving each shot, check it contains **demo data only**: no real
   names, plates (`kenteken`), frame numbers, purchase prices, or invoice
   numbers. The admin inventory editor shows private cost fields — do not
   screenshot it with real stock.
6. Save as PNG with the exact filenames above, then compress (for example
   `pngquant` or an equivalent) to keep each file well under 500 KB.
7. Add them near the top of the root `README.md` (one hero shot after the
   intro, the rest in a collapsed gallery) with descriptive alt text such as
   `alt="BaseStack admin dashboard with demo data"` and a caption noting the
   data is seeded demo data.
8. If a public demo instance is ever hosted, link it next to Quickstart and
   state clearly that it resets and contains demo data only.

When all five files exist and are embedded, issue #129 can be closed.
