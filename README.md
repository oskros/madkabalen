# Madplan

Aftensmad til hele ugen og en indkøbsliste, der passer. Kører i browseren og kan installeres på telefonen via "Føj til hjemmeskærm".

https://oskros.github.io/madplan/

## Sådan virker det

- Appen er en statisk side (Vite, React, PWA) på GitHub Pages.
- Data ligger i Supabase. Opskrifterne er fælles, mens planer, indkøbslister og vurderinger hører til en husstand. Row level security sørger for, at en husstand kun ser sine egne rækker.
- Ugeplanen laves af `src/planner.ts` ud fra kandidater fra databasefunktionen `plan_candidates`.
- Fritekst-ønsker går gennem edge-funktionen `supabase/functions/wish`, der bruger Claude. Hver husstand har 20 ønsker om dagen.
- Databaseskemaet ligger i et privat repo og migreres med Alembic.

## Lokalt

```bash
npm install
npx supabase start
npm run dev
```

`.env.local`:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<fra supabase start>
```

Lokalt kan du logge ind med e-mail i stedet for Google.

## Deploy

Push til `main` bygger og udgiver siden. Repo-variablerne `SUPABASE_URL` og `SUPABASE_PUBLISHABLE_KEY` skal være sat, og keep-alive-jobbet bruger hemmeligheden `SUPABASE_SECRET_KEY`.

Edge-funktionen:

```bash
npx supabase functions deploy wish --project-ref <ref>
npx supabase secrets set ANTHROPIC_API_KEY=<nøgle> --project-ref <ref>
```
