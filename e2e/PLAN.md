# E2E phase 2 plan

Phase 1 gives the harness, the inventory (FEATURES.md), the probes and their baseline. Phase 2 writes a spec for every testable feature, adds the review layer and the `/e2e` skill.

## Before phase 2 can run anything (owner)

1. Turn on the Email provider in Supabase Auth (project mckplqjcyebhvztwxccp). Leave "Allow new users to sign up" as it is; the allowlist trigger still guards sign-ups.
2. Merge the oar_configs scripts (`scripts/meal-plans/e2e/`) to its `main`. Then, from `/home/oar/code/oar_configs`, run `.venv/bin/python scripts/meal-plans/e2e/provision.py`. It creates the users, writes `.private/madplan-e2e-users.json` (mode 600) and puts their ids into `wipe.sql`, which then gets committed.
3. Run `npm run e2e` once in the madplan `e2e` branch. Global setup backs nothing up; the `/e2e` skill does.

## Conventions every spec follows

- Import `test` and `expect` from `./fixtures`. Open the app with `openApp()`; the `page` fixture throws on any other `goto`.
- Find things the way a person does: `getByRole` with the Danish on-screen name, then `getByText`. Add a `data-testid` only where Danish copy is ambiguous, and never for text the spec should be checking.
- Take a `shot('<state>')` at every state a person would look at: after load, an open sheet, a toast, an error, the result. The review layer only sees what was shot.
- Record what the UI showed for the data review with an `observe(name, rows)` helper (to add next to `shots.ts`), for example the dish ids on a new plan, the cards on each shelf and the grocery lines. It writes JSON to `e2e-output/observed/<project>/<spec>.json`.
- Every spec file starts from a clean household: `test.beforeAll(wipe)`, where `wipe` is already exported from `accounts.ts`. A wipe is one transaction and takes about a second.
- Past dinners come from the browser clock, not from seeded data: make the plan, then `page.clock.setFixedTime(...)` past dinner time or into later days. Write requests still use the server's clock.
- Two-user flows use the `second` page and `shotSecond`. Run them in `phone-light` and `desktop-light` only (`test.skip` on the dark projects), since sync does not depend on theme.
- Sous specs run in one project (`desktop-light`) and at most four short conversations per run. The teardown prints the cost from `my_llm_budget`. At about $0.003 to $0.01 per answer from `claude-haiku-5-5`, a run should cost under $0.10; the first real run will tell.

## Splitting the spec work

All specs share one live household, so they can be written in parallel but must run one at a time. Phase 2 adds a run lock to global setup: it creates `e2e/.auth/run.lock` with the pid and start time, waits while another fresh lock exists, takes over one older than 30 minutes, and teardown removes it.

Four agents, each in its own worktree off `e2e`, each owning whole areas so no two edit the same spec:

| Agent | Areas (FEATURES.md) | Spec files | Notes |
| --- | --- | --- | --- |
| 1 Plans | B, C | `plan-create.spec.ts`, `plan-edit.spec.ts`, `plan-drag.spec.ts`, `plan-sync.spec.ts` | Uses `page.clock` for C15 and B16; checks refusals |
| 2 Lists | D, E | `have-review.spec.ts`, `lists.spec.ts`, `lists-sync.spec.ts`, `lists-offline.spec.ts` | Two contexts; `context.setOffline` for E17; a plan made through the UI feeds D |
| 3 Recipes and settings | F, G, H, J1 to J4, K, L | `explore.spec.ts`, `recipe-sheet.spec.ts`, `rating.spec.ts`, `settings.spec.ts`, `bell-news.spec.ts` | Reviews posted on one rarely used recipe; L2 to L4 followed by an observed plan and shelf for the data review |
| 4 Sous, household, app shell | I, A, M, N | `sous.spec.ts`, `household.spec.ts`, `app-shell.spec.ts` | A13 only as e2e-2, then rejoin through A5; Sous scripted to four short conversations |

Each agent writes its specs, runs `npx tsc -p e2e` and its own files with `npx playwright test <files> --project=phone-light` (the lock queues the agents), and reports the feature ids it covered and any it found untestable. The orchestrator merges the branches, runs the full suite once across all four projects and fixes flakes.

## Review layer

Four reviewers run after the specs, each on a narrow brief, each returning findings in the report format below.

**Design review (two agents: phone, desktop).** Input: `e2e-output/shots/manifest.jsonl` and the PNGs for its size class in light and dark, `src/styles.css` (the tokens: `--paper`, `--raised`, `--ink`, `--muted`, `--line`, `--beet`, `--kale`, `--saffron`, `--danger`, the radii and shadows, and the dark overrides), and the copy rules in AGENTS.md. Each looks for: text below contrast in either theme; colours that are not tokens; text cut off, overflowing or wrapping badly (long dish names, Danish compounds); controls overlapping the tab bar, the bell, the Sous button or the phone keyboard area; misaligned grids and uneven spacing; light and dark differing in more than colour; copy that breaks the rules (long, explaining, "du", em dashes, all caps). Those checks are the floor. Each reviewer then critiques every screen as a senior product designer: hierarchy, grid and alignment (shared right edges for the bell and Sous), max width and margins on desktop (is desktop just stretched phone?), density and rhythm, affordance (do buttons look raised and tappable?), consistency of radii, shadows and icon sizes, typography scale, empty states, how horizontal shelves and scroll edges end, plain lists that look flat next to Indkøb, settings controls that look heavy or repetitive, and character as a family cooking app. Each finding names the screenshot and proposes a fix, with 2-3 alternatives where the choice is open. A full pass is expected to return 20 or more substantive findings.

**Data review (one agent).** Input: the probe results from this run against `probes/BASELINE.md`, the observed JSON from the specs and the household settings each spec used. It checks that every dish shown fits the settings in force (time, diet, allergies, excluded ingredients, hidden dishes, sources); that "Hurtigt i aften" has 12 dishes, each at most 30 minutes in total and without pre-prep; that grocery lines match the recipes' ingredients for the household's portions; and it reads the recipe sheets and cards that were shot for the problems the probes describe (names, times, cut lines). Any probe count that rose since the baseline is a finding. It also checks the source links of every recipe the UI showed with a HEAD request, paced at one per second, from a script in oar_configs (`probes.py --links`), since a link check over all 30,000 recipes per run is too slow and impolite to the sites.

**Plan quality review (one agent).** Input: `e2e-output/plans/*.json` and `summary.md` from the plan quality layer below. The agent reads as a demanding home cook and food editor: it skims every plan and reads at least 60 closely, then scores each dimension of the rubric from 1 to 5 and quotes plan files and dates as evidence:

1. **Interest and variety.** Would a family look forward to the week, or is it beige? Same format (pasta, sandwich, pizza, omelet) or cuisine on most nights or on consecutive nights; the same dish twice.
2. **Balance.** Protein classes across the week (fish, poultry, pork, red meat, vegetarian), vegetables, a starch on most nights, heavy and light nights mixed.
3. **Weeknight realism.** Total time and pre-prep against the time setting; with no limit, roasts and multi-hour braises on a Monday; recipes for 10.
4. **Side and main pairing.** The side suits the main by cuisine and role (starch, cooked vegetable, salad, bread); no doubling (potatoes with a potato dish, pasta with pasta); no side for a complete one-pot meal in "Når retten mangler noget"; no sauce, dressing, condiment or meat salad offered as the side; a plain fish or meat main gets a starch or vegetable it can be eaten with.
5. **Odd picks.** Desserts, drinks, baby food, breakfast and lunch dishes, components ("Marinade", "Dressing", "Sauce") as a main.
6. **Season.** Dishes that need produce out of season in the plan's month (asparagus, strawberries, melon, new potatoes in December), and whether in-season produce shows up.
7. **Settings hold.** Diet days (planned and as the plan screen labels them), avoid lists, include lists, time limit.

Each finding is traced to its cause in `src/planner.ts`, `plan_candidates` (oar_configs `alembic/versions/`) or the catalogue data, with a fix that uses stored data (meal type, dish type, main protein, diet facts, season tables, a stored classification) or planner logic, never matching on dish names. Data that is missing gets a proposal for a one-off classification pass whose output is stored for review before it is used.

**Spec review (orchestrator).** Failed and flaky tests with their trace, and the page errors the fixtures attached.

## Plan quality layer

`e2e/plan-quality/generate.ts` generates about 150 plans through the app's own code path (`loadPools` with the `plan_candidates` RPC as e2e-1, then `fillPlan`, with the one retry `usePlans.create` makes) and saves none of them. `e2e/plan-quality/matrix.ts` holds the settings: 3, 5 and 7 days; no, 1, 2 and all vegetarian days; vegan and pescetarian days; no limit, 30 and 45 minutes; "Til alle retter" sides; avoid lists (svampe, fisk, kylling); include lists; family mixes; and six repeats of five settings to measure variety. Plans start on a fixed Monday (`PLAN_QUALITY_START`, default 2026-12-14).

```bash
npm run plan-quality                          # fetch pools and generate, about a minute
PLAN_QUALITY_REPLAY=1 npm run plan-quality    # rerun the planner on the saved pools, no network for pools
PLAN_QUALITY_ONLY='^00[1-9]-' npm run plan-quality
```

`plan_candidates` orders with `random()` on the server and cannot be seeded, so a fetch is not reproducible. Every fetched pool is saved to `e2e-output/plans/pools/`, and replay reruns the planner on them, which is deterministic. Each plan is written to `e2e-output/plans/<id>.json`: settings, the household's standing rules, pool sizes and per dinner the planned diet, the diet the plan screen shows, and main and side with source, times, pre-prep, meal type, needs_side, main protein, proteins, heroes, diet flags, dish type, tags, season hits and ingredients. `e2e-output/plans/summary.md` holds the stats in `stats.ts`: protein and hero repetition, dish type repetition, the cuisine tags (the catalogue has no cuisine field, so this measures coverage), time spread and limits, sides on complete mains and mains without a needed side, meat sides, overlap across repeated runs, source concentration and the rule violations.

Assertions are only for clear-cut rules (`violations` in `stats.ts`): a main or side that breaks the planned diet day, a dish marked vegetarian whose main protein is meat or fish, an avoided ingredient, a missing include, a dish twice in one plan, a wrong meal type, a side on a complete main under "Når retten mangler noget", a meat side with a vegetarian main and the wrong number of diet days. Taste stays with the review. One known bug is reported but does not fail the run: the plan screen's `planDiets` relabels diet days on the finished plan by the main alone, so a "fisk" or "vegansk" label can land on a day whose side breaks it (`KNOWN_LABEL_BUG`); drop the filter once that is fixed. The run is read-only: it signs in as e2e-1, calls only `plan_candidates` and selects on `households` and `recipes`, and writes nothing to the database.

## Report format

`e2e-output/REPORT.md`, written by the skill:

```markdown
# Madkabalen e2e, <date> <time>

Commit <sha> on <branch>. Backup <file>. Run <minutes> min. Sous <$cost>. Wipe: ok (<counts>).

## Results
| Project | Passed | Failed | Skipped | Flaky |

## Findings
### <severity>: <one line>
- Feature: <id from FEATURES.md> <name>
- Where: <projects>, <screen>
- Seen: <what happened>
- Expected: <what should happen>
- Evidence: <screenshot path | probe file and ids | spec and line | trace>
- Likely cause: <code path or data mapping, if known>

## Probes
| Probe | Baseline | Now | Change |

## Plan quality
| Dimension | Score 1-5 | Evidence |
<verdict, then the rule violations and stats from e2e-output/plans/summary.md, then findings in the format above with plan file and date as evidence>

## Not covered
<feature ids skipped this run and why>
```

Severity: **blocker** (wrong data shown to a family, for example a dish their diet or allergies exclude, or data lost), **major** (a feature does not work), **minor** (works but looks or reads wrong), **nit**. Findings are grouped by severity, blockers first, with duplicates across projects merged into one finding that lists the projects.

## The `/e2e` skill

`.claude/skills/e2e/SKILL.md` runs, in order, stopping at the first failure:

1. `bash <backup script>`, which dumps the live public schema to `/home/oar/backups/madplan/`. The skill does not go on without a fresh backup file.
2. `npm run e2e` (type-check, global setup with its wipe, all specs, teardown with the cost line and the wipe).
3. The probes through the oar_configs runner, saved to `e2e-output/probes.json`.
4. `npm run plan-quality`, the plan quality layer.
5. The four reviewers, in parallel.
6. The report, and a read-only check that the test household holds no plans, lists, reviews or chat messages and exactly the two users.

`npm run e2e` alone runs only step 2.
