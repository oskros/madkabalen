# Madkabalen

Weekly dinner plans and the shopping list to match. It runs in the browser and installs on a phone via "Add to Home Screen".

https://oskros.github.io/madkabalen/

## How it works

- The app is a static site (Vite, React, PWA) hosted on GitHub Pages.
- Data lives in Supabase. Recipes are shared by everyone; plans, shopping lists and ratings belong to a household, and row-level security keeps each household to its own rows.
- `src/planner.ts` builds the weekly plan from the candidates that the database function `plan_candidates` returns.
- Two edge functions run in `supabase/functions`:
  - `chat` is Sous, the in-app assistant, which calls Claude;
  - `send-reminders` sends reminders.
- The database schema lives in a private repo and is migrated with Alembic.

## Running locally

```bash
npm install
npx supabase start
npm run dev
```

`.env.local`:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<from supabase start>
```

Locally you can sign in with email instead of Google.

## Deploying

Pushing to `main` builds and publishes the site. This needs the repo variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The keep-alive job also uses the secret `SUPABASE_SECRET_KEY`.

Edge functions are deployed by hand:

```bash
npx supabase functions deploy chat --project-ref <ref>
npx supabase functions deploy listen --no-verify-jwt --project-ref <ref>
npx supabase functions deploy recipe-from-photo --project-ref <ref>
npx supabase secrets set ANTHROPIC_API_KEY=<key> --project-ref <ref>
```
