# Contributing to WTW

Setup, local Supabase and the full test commands are in the [README](README.md).

## Branches

- Work on a branch named `name/topic` (for example `josh/discover-filters-v2`), one task per branch.
- Never push to `main`. It is protected: changes land only through a pull request, and
  force-pushes and deletion are blocked.
- Don't create branches or commits on someone else's behalf without asking them.

## Pull requests

- A PR needs **1 approving review** and the **`validate`** CI check must pass. The local
  database/API `integration` job must pass too before merging, since deploy waits on it.
- Approvals are dismissed when new commits are pushed, and the most recent push needs
  its own approval, so re-request review after changes. Resolve all review threads.
- Merge with a merge commit or squash.

## Migrations

- **One migration per PR**, in `supabase/migrations/`, numbered after the latest
  migration on `main` (`0062_...` if `main` ends at `0061`). Rebase and renumber if another
  migration lands first.
- **Merge order matters.** After a merge to `main`, CI deploys with `supabase db push`
  _without_ `--include-all`, so a migration numbered lower than one already applied on
  the hosted project is not applied. Merge migration PRs in number order.
- Never edit a migration that is already on `main`; fix forward with a new one.
- Keep migrations compatible with the previous `api` function: migrations deploy first and
  there is no automatic rollback.

## No secrets

This repository is public. Never commit keys, passwords, tokens, project refs, IP addresses
or `.env.local`. Public app values go in `EXPO_PUBLIC_*` variables (see
[.env.example](.env.example)); server values are Supabase Edge Function secrets; CI values
are GitHub environment secrets. Anything `EXPO_PUBLIC_*` ships inside the app.

## Before opening a PR

```sh
npm run lint
npm run typecheck
npm test -- --ci --runInBand
npx expo export --platform android
deno check --config supabase/functions/api/deno.json supabase/functions/api/index.ts
```

If you touched the backend or a migration, also run the Deno tests, `supabase db reset`,
`supabase test db`, and `npm run test:api` with the function served (see the README).

## AI assistance

If an AI tool wrote or substantially shaped code, docs or a review response, say so in the
PR description or comment: which tool, and what it did. You are still the author: read
every line, run the tests yourself, and only claim checks you actually ran.
