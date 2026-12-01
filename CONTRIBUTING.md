# Contributing to Airbuddy

## Every change comes with a test

The test suite grows with the app, one pull request at a time:

- **A change to what riders see or do** adds or updates an app test in `e2e/`.
- **A bug fix** adds a test that fails without the fix, so the bug can't quietly come back.
- **A database change** (new migration) adds to `supabase/tests/`, and the SQL file for the live project goes in the PR
  description as usual.
- **New logic in `src/lib`** gets a `*.test.ts` next to it.
- **A new outside service** (an API the server calls) goes through `externalUrl()` and gets a stand-in in
  `e2e/mock-server.ts`, so tests never call the real thing.

Never skip or delete a failing test to get a green tick. Fix the app, or change the test only when the behaviour was
meant to change, and say why in the PR.

## Before opening a pull request

```bash
npm run lint
npm test
npm run test:e2e   # needs `npx supabase start`
```

GitHub runs the same checks on every pull request. [TESTING.md](TESTING.md) explains how to run them and read the
results.
