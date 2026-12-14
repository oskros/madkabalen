# Shared planning logic

The planner (`src/`) and Sous (`supabase/functions/chat`) must pick dishes by the same rules. Code both need lives in `supabase/functions/_shared/` and is imported by both: the app imports `../supabase/functions/_shared/x` (Vite resolves it, no alias), the Deno functions import `../_shared/x.ts`. Nothing there may import from `src/` or use Node or browser APIs.

`src/sharedLogic.test.ts` fails if a rule listed there is declared outside `_shared`, or if a `plan_candidates` call skips `candidateArgs`. SQL rules live in the private oar_configs migrations. `supabase/sql-limits.json` is a snapshot of the database caps below, and `src/sqlLimits.test.ts` fails when the TS mirror differs from it. After a migration that touches `plan_candidates` or `browse_recipes`, run `scripts/meal-plans/check-app-limits.py <app> --write` in oar_configs against that database and commit the refreshed snapshot with the TS change.

## Where each rule lives

| Rule | Authoritative | Also used by | Guard |
|---|---|---|---|
| Season month: the month most planned evenings fall in (`seasonMonth`) | `_shared/planning.ts` | planner pools (`poolCache`), Sous search (`agent.ts`); SQL only receives `p_month` | sharedLogic test; chatAgent test |
| Pool arguments: limits per pool, exclude keeps the newest 200, month required, `ids` (at most 300) restricts a pool to given recipes, as for the side recipes a source suggests (`candidateArgs`, `POOL_LIMITS`) | `_shared/planning.ts` | `api.loadPools`, Sous `search_recipes` | sharedLogic test |
| Database caps on `plan_candidates` / `browse_recipes` (`CANDIDATE_LIMITS`, `WORD_MIN`, `WORD_MAX`, `BROWSE_MAX`) | SQL | `_shared/planning.ts`, `chat/logic.ts` | sqlLimits test against `supabase/sql-limits.json`; `check-app-limits.py` refreshes the snapshot |
| Time limit: total = active + passive, unknown time passes (`fitsTime`) | SQL `plan_candidates` | planner per evening via `fitsTime` | sharedLogic test (TS side only) |
| Side dishes take at most 45 min (`SIDE_MAX_MINUTES`) | `_shared/planning.ts` | planner sides pool, Sous side search, `find_recipes` | sharedLogic test |
| Neighbouring plans count ±7 days (`NEIGHBOUR_DAYS`) | `_shared/planning.ts` | `contextFor` (app), neighbour query (`handler.ts`) | sharedLogic test |
| Recent dishes held back 28 days (`CONTEXT_DAYS`) | `_shared/planning.ts` | app only; Sous excludes only the plan and its neighbours | sharedLogic test |
| Dishes on a plan (`dinnerRecipeIds`) | `_shared/planning.ts` | planner, undo, Sous `replace_dish` | sharedLogic test |
| Diet flags `is_vegetarian`, `is_vegan`, `is_pescetarian` (real fish) | SQL `recipe_facts` | read as data everywhere | none needed |
| Diet days and fitting (`dietDays`, `fitsDiet`, `sideFits`, `dinnerDiet`, `clampDiet`) | `_shared/diet.ts` | planner, Sous `dayDiet` / `replace_dish`, `pairedWith` | sharedLogic test |
| Evening type names (`DIET_LABEL`: vegansk, vegetar, fisk) | `_shared/diet.ts` | Sous plan summary and search lines; the app's own labels in `PlanSettings.tsx` and `Madplan.tsx` | none (copy) |
| Household diet, avoid words (ingredients only), allergies (`diet_allows`) | SQL | every RPC that filters dishes; the app and Sous only pass `p_avoid` | none needed |
| Side pairing (`sideSuits`, `needsSide`, `covered`, `pairs`, `inSidePool`); must-haves stivelse, groent, protein over friskhed (`musts`, `mustTier`) | `_shared/pairing.ts` | planner, Madplan, Sous (Sous only filters with `sideSuits`; the planner alone ranks sides) | sharedLogic test |
| Side pool: meal_type side, plus baking whose pairing is role side with starch_kind bread (`breadSide`, `inSidePool`) | SQL `plan_candidates`, `browse_recipes` (p_meal_type side) | planner sides pool, Explore "Tilbehør til", Sous `search_recipes` and `find_recipes` | pairing test; chatAgent test |
| Season boost and off-season penalty, both on heroes | SQL `plan_candidates`, `browse_recipes` | not in TS | none needed |
| Staples: at most one plain starch per evening ("+ ris"); source staple first, then the cuisine ranking (soups from their own rows, none for asiatisk), stand-ins for diet and allergies, else a starchy side recipe (`sourceStaple`, `fallbackStaple`, `servable`, `canServe`, `stapleCycle`, `nextStaple`); the main counts as full of starch once a staple is on the plate (`withStaple`); a side recipe that matches a source tip ranks first (`sidePreference`, from `served_with[].sides` ids the loader stores) | `_shared/staples.ts`; SQL `staples`, `staple_cuisines`, `household_staples` | planner `pickPlate` / `swapStaple`, Madplan staple sheet, Sous plan summary and side checks (`plateMain`) | sharedLogic test; staples test |
| Variety: key-ingredient overlap (`keyOverlap`, `SHARED_PROTEIN_WEIGHT`), protein spacing (`proteinFits`, `PROTEIN_PER_WEEK`), pick tiers (`TIERS`, `firstByTier`, `tierOf`) | `_shared/variety.ts` | planner mains and sides; Sous via `mainTier` in `chat/logic.ts`: `search_recipes` lists mains best tier first for the evening in `date` (else the evenings that can change), against the plan and the neighbouring plans; `replace_dish` refuses a searched main when the same search had one in a better tier, unless `requested` (a dish the family named) | sharedLogic test; chatAgent test |
