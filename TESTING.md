# Testing Airbuddy

Airbuddy has automatic regression tests: checks that the app still works the way riders use it. They run by
themselves on every pull request, and you can run them any time. When something breaks, a red ✗ shows on the pull
request before it reaches the live site.

## The three layers

| Layer | What it checks | Where | Time |
| --- | --- | --- | --- |
| **App tests** (end to end) | A real browser at Android-phone size goes through the app like a rider: sign up, add a trip, match, chat, book, verify a boarding pass | `e2e/*.spec.ts` | ~3 min (+2 min build) |
| **Database tests** | Matching rules, privacy (who can see what), requests, plans, booking, notifications, login limits, locked name and gender | `supabase/tests/*_test.sql` | ~30 s |
| **Unit tests** | Small pieces of logic: phone numbers, flight data, boarding-pass barcodes, ride times, Uber links, error messages | `src/lib/*.test.ts` | ~1 s |

Plus a **live smoke check**: a quick, read-only look at the real site (landing, login, privacy pages). It runs every
night and when started by hand, never on pull requests, and it doesn't sign in or send any SMS.

## What the app tests cover

Each line is a test. The browser behaves like current Chrome on Android, and any page error fails the test, even if
the screen looks fine.

**Landing and sign-up** (`e2e/login-and-profile.spec.ts`)
- A new visitor on a phone taps "Find a ride buddy", gets the Home Screen sheet, then reaches login
- Signed-out visitors are sent to login and come back where they were going
- Phone login rejects a bad number and a wrong code
- A new rider must add a photo, name, gender and the 18+ consent before using the app
- Details typed before the photo stay put after the upload, a "photo missing" message and a page reload (Android
  often reloads after the camera)

**Profile**
- Name and gender are locked once set; "Ways to log in" shows the masked number and offers to link Google
- A rider who signed up without a number (as with Google) adds one with an SMS code; an empty account the number
  already had is folded in, and logging in with the number then reaches the same account
- A number that already has an account with trips can't be added to another account
- Signing out and back in goes straight to Your trips
- Deleting the account removes it; the same number then starts from scratch

**Adding a trip** (`e2e/add-trip.spec.ts`)
- Every new trip shows the "Before you share a ride" safety note, which must be ticked before saving ("Go back" keeps the form)
- By flight number: looked up by itself, shown as "Flight found" with the address box focused next, leave-by time filled in (2.5 hours before), area chips, people count
- A flight number with two routes asks which one the rider is on; the list folds into the chosen route, with "Change route"
- An unknown flight can be entered by hand with the airport search; the trip page says it isn't checked yet
- When the flight service is busy, the rider is told and can type the details
- "Use my current location" fills in the address and area
- A trip from the airport uses the landing time
- A late booking whose suggested leave time is already over is told on the card at once, with "Leave now"
- Missing details get a clear message instead of a half-saved trip

**DigiLocker ID check** (`e2e/id-verification.spec.ts`)
- Optional on Profile and offered on the trip page after a trip is added; DigiLocker (stand-in) sends the rider back,
  the name and gender from the ID replace the profile's, and it's never offered again
- Other riders see "ID verified" on the match card; only the date is kept

**Matching, chat and the ride** (`e2e/match-and-chat.spec.ts`)
- Two riders 300 m apart on the same flight match; the card shows area, distance, timing and party, never a surname
- Ask to share (the button shows "Sending…" at once, even on a slow network) → the other rider sees "Someone wants to share" → Accept and chat
- Chat: quick reply and typed message (with the Android Chrome crash from PR #20 reproduced, so it can't come back)
- Chat: a message shows straight away; if it can't be saved it stays marked "Not sent", and a tap sends it again
- Propose a plan → accept → "Ride confirmed" for both
- "I'll book it" → Book on Uber link → share the driver → the other rider sees it
- "Stay safe with …" note pinned in a confirmed ride; donation card with the UPI ID after booking; Safety menu in the chat, also opened by the reminder link (?safety=1)
- A declined request tells the asker; riders 12 km apart don't match
- Same-gender matching is on by default for women and hides riders of another gender

**Growing the rider base** (`e2e/grow.spec.ts`)
- When nobody matches, the closest rider (about 13 km away) is listed; "Ask anyway" asks first, and the asked rider sees who it is and can accept
- "Invite a ride buddy" shares a WhatsApp message with the day, time, area and link; the link shows only first name, airport, time
  and area, keeps the details through sign-in, opens Add a trip with the day and airport picked, and closes once the trip is cancelled
- A signed-out visitor picks way, airport and day on the home page, sees how many riders are looking there, and keeps those picks through sign-in

**Boarding pass** (`e2e/boarding-pass.spec.ts`)
- A screenshot of the rider's own pass gives the trip "Boarding pass verified"
- Someone else's pass, or a pass for another day, is refused with the reason

**Flight changes** (`e2e/flight-changes.spec.ts`)
- A 50-minute delay shows "Delayed 50 min" on Your trips and the trip page, and offers a later leave time that the rider can take
- The ride buddy sees the delay on their trip and in the chat
- A cancelled flight closes the chat for both riders; the buddy reinstates it and the chat opens again

**Feedback and admin dashboard** (`e2e/admin.spec.ts`)
- A rider sends a problem report from Your trips; it shows on the admin dashboard with first name, page and phone type
- Riders get no dashboard link and "page not found" at /admin; marking a report done moves it out of the new list

**Prompts and pages** (`e2e/prompts.spec.ts`)
- On a phone, Your trips shows the Home Screen sheet and the alerts card once, and remembers "Not now"
- Privacy and Terms open without signing in

### What the tests use instead of real services

The app tests never spend money or depend on someone else's servers:

| Real service | In the tests |
| --- | --- |
| Supabase (database, login, photos, chat) | A full local copy, started with `npx supabase start`, with every migration in `supabase/migrations` applied |
| VerifyNow SMS | A stand-in that accepts the code `123456` for any number |
| Google address search and current location | A stand-in that knows a few Bengaluru addresses (`e2e/fixtures.ts`) |
| AeroDataBox flights | A stand-in with three flights: 6E 2131 (one route), AI 101 (two routes), 6E 5310 (into Bengaluru); 6E 999 answers "busy" |
| Cloudflare bot check | Off (it needs Cloudflare's widget) |
| Push notifications | Only the prompt is checked; nothing is sent |

The stand-ins live in `e2e/mock-server.ts`. The app talks to them only when `E2E_MOCK_URL` is set, and never on Vercel
(`src/lib/externalUrl.ts`). One database rule is relaxed for the local copy only: photos may come from
`http://127.0.0.1` (`e2e/db/test-overrides.sql`).

### Not covered yet

These need a real device, a real account or a later PR. Add tests when the work happens:

- iPhone Safari (needs WebKit in CI; worth adding as a second browser once the suite is stable)
- Google sign-in, the Cloudflare widget, real push delivery, and the camera scanner (uploads are tested)
- Live chat updates without a reload (tests reload to stay reliable)
- Cancel a trip or a confirmed ride, block and report
- The flight re-check job calling the real flight service (tests apply its results directly; the database rules are in `supabase/tests/flight_check_test.sql` and `flight_changes_test.sql`)

## Growing the tests with every PR

The rule, also in the pull request template:

1. **Every PR that changes what riders see or do adds or updates a test** for that change.
2. **Every bug fix adds a test that fails without the fix.** That's what stops the bug coming back.
3. **Changes to the database add to `supabase/tests`** (rules about who can see or do what).
4. **Never delete or skip a failing test to get a green tick.** Fix the app, or change the test only when the behaviour
   was meant to change, and say so in the PR.

Where to add a test:

- A new screen or step → a new `test(...)` in the matching `e2e/*.spec.ts`, or a new file for a new area.
- A new outside service → teach `e2e/mock-server.ts` to answer for it, and wrap the URL with `externalUrl()`.
- New logic in `src/lib` → a `*.test.ts` next to it.

## How to run the tests

### On GitHub (no setup)

- **Automatically**: every pull request and every change to `main`. The result shows as a ✓ or ✗ next to the commit
  and at the bottom of the pull request.
- **By hand**: GitHub → **Actions** → **Tests** → **Run workflow** → pick the branch → **Run workflow**. This also runs
  the live smoke check.
- **Nightly**: at 03:00 India time.

To stop broken PRs from being merged at all: GitHub → **Settings** → **Branches** → add a rule for `main` →
"Require status checks to pass" → pick *Lint and unit tests*, *Database tests* and *App tests on a phone-sized browser*
(not the live check, which doesn't run on pull requests).

### On your computer

You need Node 22 and Docker Desktop (for the local Supabase).

```bash
npm install
npx playwright install chromium   # the test browser, once
npx supabase start                # local Supabase; first time downloads ~2 GB
npm run test:e2e                  # app tests (builds the app first)
npm test                          # unit tests
npm run test:live                 # read-only checks of the live site
npm run test:e2e:report           # opens the report of the last app-test run
```

`npx supabase stop` shuts the local Supabase down. Set `E2E_SKIP_BUILD=1` to skip rebuilding when only tests changed.
Database tests need Postgres 16 with PostGIS: `PGHOST=... PGUSER=... npm run test:db`.

## Reading the results

**On a pull request**: scroll to the checks at the bottom. Four lines:

- *Lint and unit tests*, *Database tests*, *App tests on a phone-sized browser* (and *Live site smoke check* when run by
  hand or nightly). Green ✓ means everything passed.
- A red ✗: click **Details**. The failing test's name says what broke in plain words, for example
  "two riders match, agree a plan in chat…", followed by the step that failed and what was expected.

**Seeing exactly what happened**: open the run (Actions → the run), scroll to **Artifacts** and download
**playwright-report**. Unzip it and open `index.html`. Each failed test has:

- a **screenshot** of the phone screen at the moment it failed,
- a **video** of the whole test,
- a **trace**: a step-by-step replay with every click, page and network call. Drag `trace.zip` onto
  [trace.playwright.dev](https://trace.playwright.dev) to open it.

A test that failed once and passed on the automatic retry is marked **flaky**. It still passes, but it's worth a look.
