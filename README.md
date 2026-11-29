# WTW — "What's the Word?"

**Stop debating. Start deciding.**

WTW is a social decision app for friends who want to pick where to eat or what to do
without the endless group-chat debate. Someone starts a Pick, everyone privately swipes
Yes / Maybe / No on the same shared pool of nearby places, WTW ranks the options with an
explainable score, the group votes on the top three, and one winner comes out the other
end, with RSVPs so you know who is actually going.

Group plans stall even when everyone wants to meet up: nobody wants to suggest first,
preferences come out one at a time, and the option space is too big to reason about in a
chat thread. Maps and review apps help one person find a place; WTW helps a _group_ agree on one.

CSE 416 · Software Engineering · Fall 2026 (Stony Brook University)

## Try it

- **iOS:** [WTW: What's the Word? on the App Store](https://apps.apple.com/us/app/wtw-whats-the-word/id6829039300).
  Version 1.0.0 is live; 1.1.0 is in TestFlight.
- **Android:** there is no Play Store listing. The team uses an internal EAS `preview`
  build shared by install link.

Screenshots: see `docs/screenshots/` (to be added). Early Milestone 3 captures, from before
the UI redesign, are in [docs/img/](docs/img/).

## Features

- **Picks:** start a Pick for a group, or share its code or link. Everyone swipes Yes / Maybe / No
  privately, WTW ranks the options, the group votes on the top three, and a winner is named. Then RSVP.
- **Groups:** reusable groups with invitations, group chat and group ideas.
- **Friends and usernames:** friend requests, unique usernames, shareable profile links/QR.
- **Hang posts:** post a plan (where/when) to friends and collect attendees.
- **Discover:** browse nearby places, including custom (searched) locations.
- **History:** past Picks and winners.
- **Notifications and activity:** an inbox of invites and updates, plus Expo push notifications.
- **Safety:** report and block on people, messages and group members; profile photo
  moderation; account deletion.

## Architecture

```
Expo Router app (iOS / Android, TypeScript)
        │  HTTPS + user JWT                     reads via RLS
        ▼                                            │
Supabase Edge Function `api` (Hono, Deno) ──────► Postgres (RLS) + Auth + Storage
        │
        ├─ Place provider adapter → Google Places (or MockProvider), daily call caps
        └─ Expo push service
```

- The app talks to **one Edge Function, `api`** (Hono). It verifies the caller's token and is
  the only writer to the database, using a server-only service-role client.
- **Postgres** is the source of truth; row-level security governs every client read.
- **Google Places** sits behind a provider adapter (`supabase/functions/_shared/places/`),
  with a mock provider for tests and daily call caps enforced server-side.
- **Push** goes through Expo's push service; Auth email is sent through Resend SMTP
  (configured in the hosted project, not in this repo).

More detail:

- [docs/api-integration.md](docs/api-integration.md): HTTP and database contract, local tests, deployment
- [docs/design.md](docs/design.md) and [docs/decisions.md](docs/decisions.md): design and decision log
- [docs/google-picks.md](docs/google-picks.md): Google-backed Pick decks
- [docs/moderation.md](docs/moderation.md) and [docs/privacy-inventory.md](docs/privacy-inventory.md): safety and data handled
- [docs/release-readiness.md](docs/release-readiness.md), [docs/app-store.md](docs/app-store.md),
  [docs/release-checklist.md](docs/release-checklist.md), [docs/app-review.md](docs/app-review.md): releases
- [CHANGELOG.md](CHANGELOG.md) and [CONTRIBUTING.md](CONTRIBUTING.md)

```text
app/                        Expo Router screens ((tabs)/ = Picks, Discover, Friends, Profile)
src/                        components, hooks, API client, mock mode
supabase/functions/api/     the Hono Edge Function and its database adapters
supabase/functions/_shared/ pure TypeScript domain logic (ranking, state, places), shared with the app
supabase/migrations/        numbered SQL migrations (0001, 0002, ...)
supabase/tests/             pgTAP / SQL tests
tests/                      Jest tests; tests/api = HTTP integration; tests/db = concurrency checks
```

## Run locally

Prerequisites: Node 22, npm, Git. For the backend: the
[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started),
Docker (running), and Deno 2. Python 3 and `psql` for the concurrency tests.

```sh
git clone https://github.com/mopsha/WTW-CSE416.git
cd WTW-CSE416
npm ci
cp .env.example .env.local
```

### Mock mode (no backend)

Set `EXPO_PUBLIC_USE_MOCK=1` in `.env.local`, then `npx expo start`. Every screen runs against
local fixtures; the sign-in code is `123456`.

### Local Supabase

```sh
supabase start                 # applies migrations + seed (first run pulls images)
supabase status                # local API URL and anon key for .env.local
supabase functions serve api   # separate terminal
curl http://127.0.0.1:54321/functions/v1/api/health   # {"status":"ok"}
npx expo start                 # separate terminal
```

Put the local URL and anon key from `supabase status` in `.env.local` (never the secret keys).
A phone can't reach `127.0.0.1`: use your computer's LAN address for
`EXPO_PUBLIC_SUPABASE_URL` and restart Expo after changing it. Locally, sign-in emails land in
Mailpit at http://127.0.0.1:54324. `supabase db reset` returns to a fresh seeded state; the seed
includes a demo Pick you can join with `private.seed_add_participant` (see `supabase/seed.sql`).

The backend uses `MockProvider` for places unless `PLACES_PROVIDER=google` (Discover) or
`PICK_PLACES_PROVIDER=google` (Pick decks) is set along with a Google key. See the server-side
section of [.env.example](.env.example).

## Tests

These match [CI](.github/workflows/ci.yml).

```sh
# App and shared logic
npm run lint
npm run typecheck
npm test -- --ci --runInBand
npx expo export --platform android

# Edge Function (Deno)
deno check --config supabase/functions/api/deno.json supabase/functions/api/index.ts
deno test --config supabase/functions/api/deno.json supabase/functions/api/app_test.ts \
  supabase/functions/api/people_test.ts supabase/functions/api/birthdays_test.ts \
  supabase/functions/api/recentWinners_test.ts

# Database (local Supabase running)
supabase db reset
supabase test db               # pgTAP / RLS tests in supabase/tests/

# Concurrency checks (psql against the local database), e.g.
python3 tests/db/pr42_concurrency.py --dsn 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
# CI also runs avatar_, username_, taste_, notification_ and social_activity_concurrency.py,
# plus discover_location_upgrade.py against a pre-0061 database.

# HTTP integration (with `supabase functions serve api` running)
node tests/api/wait.mjs
npm run test:api
```

## Deploy

- **Backend:** merging to `main` runs CI. When `validate` and the local database/API
  `integration` job both pass, the `deploy` job links the hosted Supabase project, runs
  `supabase db push` (pending migrations only), then `supabase functions deploy api`. Pull
  requests never deploy. Because `db push` runs without `--include-all`, migrations must be
  numbered in order after the latest one on `main`; see [CONTRIBUTING.md](CONTRIBUTING.md).
  Details and recovery: [docs/api-integration.md](docs/api-integration.md#main-to-wtw-dev-deployment).
- **iOS:** EAS Build and Submit with the `production` profile (build numbers auto-increment):

  ```sh
  npx eas-cli@latest build -p ios --profile production
  npx eas-cli@latest submit -p ios --latest     # to TestFlight / App Store Connect
  ```

  `EXPO_PUBLIC_*` values for builds come from the EAS environment matching the profile, not
  `.env.local`. Release steps: [docs/release-checklist.md](docs/release-checklist.md).

- **Android:** `npx eas-cli@latest build -p android --profile preview` produces the internal
  install link.

## Team

|           | Area                                      |
| --------- | ----------------------------------------- |
| **Mike**  | Mobile UX, live coordination, releases    |
| **Josh**  | Place provider and Edge Function services |
| **Alan**  | Decision engine and data model            |
| **Razin** | Accounts, groups, security                |

CSE 416 · Software Engineering · Fall 2026 · Stony Brook University
