# Airbuddy

Share a cab to or from the airport with a traveller nearby. Riders add their flight and address; Airbuddy matches
people at the same airport whose addresses are within 2 km and whose ride times are within 1 hour, lets them chat,
and records the ride plan they agree on.

Built with Next.js (as an installable web app) and Supabase (Postgres + PostGIS, auth, photo storage, realtime chat),
hosted on Vercel.

## How it works

| Piece | Where |
| --- | --- |
| Matching rules (2 km, 1 hour, same airport, seats/bags, same-gender, blocks) | `find_matches()` in `supabase/migrations/20261025000000_init.sql` |
| Request → chat → ride plan → confirmed | `request_match`, `respond_to_request`, `propose_plan`, `accept_plan`, `cancel_match` in the same file |
| Privacy: other riders never see an address | Row-level security on `trips`; matches expose only a distance band and area |
| Flight lookups (AeroDataBox), cached per flight per day | `src/lib/flights.ts` |
| Address search (Google Places API, new) and current location to address (Geocoding API) | `src/lib/places.ts` |
| Ride time for arrivals: live ETA + 45 min (domestic) / 75 min (international) | `src/lib/rideTime.ts` |
| Booking: one rider claims it, opens Uber (or Ola) with the trip filled in, then shares the trip link and driver | `src/app/chat/[id]/Booking.tsx`, `src/lib/rideLinks.ts`, `supabase/migrations/20261025000300_booking.sql` |
| UPI donation prompt after a confirmed ride | `src/app/chat/[id]/Donation.tsx` |
| Phone login: SMS code via Message Central VerifyNow, then a Supabase session | `src/app/login/actions.ts`, `src/lib/verifynow.ts` |
| Login abuse limits: Cloudflare Turnstile, 3 codes per number per 15 min, 10 per IP per hour | same file, `phone_verifications` table |
| Profile photo required before matching; stored in the `avatars` bucket | `src/app/profile/PhotoUpload.tsx`, `20261025000400_phone_login.sql` |
| Trips and chats deleted 7 days after travel | `supabase/migrations/20261025000100_cleanup.sql` |

## Setting it up

1. **Supabase**: create a project in the **Mumbai (ap-south-1)** region. In the SQL editor, run the files in
   `supabase/migrations/` in order.
2. **Phone login (VerifyNow)**: sign up at [Message Central](https://console.messagecentral.com/onboarding/signup), choose
   VerifyNow, and copy your Customer ID and password into `VERIFYNOW_CUSTOMER_ID` and `VERIFYNOW_PASSWORD`. Each code
   costs about ₹0.30; top up the wallet before launch.
   **Bot check**: in Cloudflare, add a Turnstile widget for your domain and copy the site key and secret key into
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
   In Supabase, under Authentication → Providers → Email, keep email enabled (phone logins use a stand-in address
   on `PHONE_LOGIN_EMAIL_DOMAIN` that never receives mail) and turn off "Confirm email". Under Authentication → Rate
   Limits, raise "token verifications" (every phone login is checked from the server's address, so the per-IP default
   is shared by all riders).
   Limits: 3 codes per number per 15 minutes, 10 per IP per hour, `OTP_DAILY_LIMIT` (default 500) across everyone per
   day. VerifyNow and login errors appear in the Vercel logs, prefixed `[verifynow]` and `[login]`.
3. **Google sign-in** (optional second option): in Google Cloud, create an OAuth client (Web application) with the redirect URI Supabase shows
   under Authentication → Providers → Google, then paste the client ID and secret there. Under Authentication → URL
   Configuration, add your site URL and `https://<your-domain>/auth/callback`. So riders can link Google and their
   number to one account (Profile → Ways to log in), turn on **Allow manual linking** under Authentication → Sign In /
   Providers (in the auth settings at the top of the page).
4. **Google Maps**: in the same Google Cloud project, enable **Places API (New)** (address search) and **Geocoding API**
   (turns "Use my current location" into an address and area), and create an API key restricted to those two APIs.
   Set a budget alert, and cap requests per day under each API's Quotas page.
   Google Maps needs a billing account linked to the project (Billing → Link a billing account), even within the free
   monthly usage. Without Geocoding, current location falls back to OpenStreetMap's free Nominatim service.
5. **AeroDataBox**: subscribe on [RapidAPI](https://rapidapi.com/aedbx-aedbx/api/aerodatabox/pricing) and copy the key into
   `RAPIDAPI_KEY`. Each lookup of a new flight and date costs 2 units; every rider on the same flight and date shares one lookup (refreshed after 6 hours on the day, 12 hours for the next two days, 24 hours further out), and the delay re-check reuses it when it is under 30 minutes old.
   The free Basic plan (400 units, about 200 lookups a month, non-commercial) is enough to test; Pro (5,000 units,
   about 2,500 lookups) suits launch. Set `FLIGHT_LOOKUPS_PER_MONTH` to match your plan (default 180).
   "Find my flight" (browse an airport's departures or arrivals board) also costs 2 units per half-day board, shared by every rider for 12 hours (today) or 24 hours (later days); its own cap is `FLIGHT_BOARDS_PER_MONTH` (default 60), also editable on the admin page.
6. **Notifications (web push)**: run `npx web-push generate-vapid-keys` and put the public key in
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and the private key in `VAPID_PRIVATE_KEY` (redeploy after adding, since the public key is
   built in). Riders get alerts for new matches, requests, replies, chat messages, plans and cancellations. On iPhone, alerts
   only work after the rider adds the app to the Home Screen; the app shows them how. Send errors appear in the Vercel logs as `[push]`.
7. **Vercel**: import the GitHub repository, add the variables from `.env.example`, and deploy.
8. **Admin dashboard** (`/admin`): set `ADMIN_LOGINS` to the owner's 10-digit mobile number and/or Google email,
   comma-separated. Those accounts see an "Admin dashboard" button on Profile: usage, SMS and flight-lookup limits,
   problems and ideas riders send from the app, errors and crashes (kept 30 days), safety reports, background jobs and a
   check of these settings that never shows their values. Everyone else gets "page not found".

Without the flight or maps keys the app still works: riders enter flight details by hand and use their current location.

## Boarding pass verification

Riders scan or upload their boarding pass on the trip page. The barcode (IATA BCBP, usually PDF417) is read in the
browser with `zxing-wasm`; PDFs are rendered with `pdfjs-dist`. Only the barcode text reaches the server, which checks the
name against the profile and the flight, date and airport against the trip (`src/lib/boardingPass.ts`), then sets
`trips.boarding_pass_verified_at`. Barcodes aren't signed, so treat this as a trust signal. The decoder files in
`public/zxing_reader.wasm` and `public/pdf.worker.min.mjs` are copied from `node_modules`; copy them again after upgrading
either package.

## Development

```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
npm test                     # unit tests
npm run test:db              # database tests; needs local Postgres 16 + PostGIS (PGHOST/PGPORT/PGUSER)
npm run test:e2e             # app tests in a phone-sized browser; needs `npx supabase start` (Docker)
npm run lint
```

Every pull request runs all of these on GitHub. See [TESTING.md](TESTING.md) for what they cover, how to read the
results, and [CONTRIBUTING.md](CONTRIBUTING.md) for the rule that each change adds or updates a test.
