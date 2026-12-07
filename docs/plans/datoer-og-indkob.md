# Datoer og madplaner

Goal: a meal plan is a set of dinners on real dates, not one plan per ISO week with dag 1-7. Plans can be any length, skip days, and be changed after they are made. Every dinner has a date, which push reminders (thaw, pre-prep) build on.

Status (2026-12-07): phase 1 (dates under the hood) is merged, migration `e4b8d2f6a9c3` in oar_configs. Phase 2 (dated plans on the Madplan tab) is built on branch `dated-plans-2` with migration `b8d4e2a6c1f9` in oar_configs, not yet applied live; the chat edge function needs redeploying with it. Phases 3 and 5 (adjusting, then push) are next. Phase 4 (shelf-life notes) stays parked: Phase 0 failed its acceptance bar (section 10) and the owner wants more UAT before deciding on notes. The app is in UAT (`AGENTS.md`), so data shapes may break.

The Week.tsx and Lists.tsx refactor has landed: shared PageHeader and TabBar, RecipeSheet in its own file, and Lists split into ListRows and ListSheets. File:line references below are from before the refactor; follow the code to its new home.

## 1. Concepts and words

| Concept | Danish UI word | What it is |
|---|---|---|
| Dinner | **middag** | One dinner on one date: a main dish and maybe a side. A household has at most one dinner per date. |
| Plan | **plan** | The dinners made in one go, with their wishes (ønsker) and chat. In practice this is what you shop for together, so the main tab groups by plan. |
| Shopping list | **Indkøb** (exists) | The single default list. Plan items land on it when a plan is ready, next to the household's own items, as today. |

There is no separate shopping-trip concept. A plan has many dinners, and each dinner belongs to exactly one plan. Two plans never share a date.

Copy rules: terse, sentence case, no em dashes. Dates are written "ons 16. dec", without the month when it is obvious ("ons 16."). For the coming days use "I aften", "I morgen", then weekday names. Plan headings use a date range: "6.-12. dec, 7 middage".

## 2. Data model

### 2.1 Today (what the design relies on)
- `plans(id, household_id, week text 'YYYY-Www', status draft|locked, settings jsonb, updated_at)` is unique on `(household_id, week)` (`a1f3c9d2e7b4:41-49`).
- `plan_slots(plan_id, day 1..7, main_id, side_id, locked)` has primary key `(plan_id, day)` (`a1f3c9d2e7b4:51-58`).
- `list_items.plan_id` and `plan_day smallint check 1..7` (`d3a9f1c5e7b2:51-52`), with unique index `(list_id, plan_id, key) where plan_id is not null` (`f2b6d8a4c9e1:30`). There is one row per ingredient per plan, and `plan_day` is the first day that needs it.
- RLS on `plan_slots` joins `plans` (`a1f3c9d2e7b4:105-107`).
- On the client: `savePlan` upserts the plan by `(household_id, week)`, then deletes slots with `day > slots.length` (`src/api.ts:123-141`). `loadPlan(week)` is at `src/api.ts:101-121`; `savedWeeks` at `src/api.ts:83-85`.

### 2.2 New shape

```sql
-- plans: no longer tied to a week
alter table plans add constraint plans_id_household unique (id, household_id);
alter table plans drop constraint plans_household_id_week_key;
alter table plans alter column week drop not null;            -- dropped in cleanup
alter table plans add column created_at timestamptz not null default now(),
                  add column ready_at date;                   -- set when status becomes 'locked', cleared on 'draft'

-- plan_slots: a dinner on a date
alter table plan_slots add column household_id uuid, add column date date;
-- backfill (2.4), then:
alter table plan_slots alter column household_id set not null, alter column date set not null;
alter table plan_slots drop constraint plan_slots_pkey;
alter table plan_slots add primary key (household_id, date);   -- one dinner per date, enforced by the database
alter table plan_slots add foreign key (plan_id, household_id) references plans(id, household_id) on delete cascade;
alter table plan_slots drop constraint plan_slots_day_check;
alter table plan_slots alter column day drop not null;         -- dropped in cleanup
create index plan_slots_plan_idx on plan_slots (plan_id, date);

-- list rows: first dinner date instead of day number
alter table list_items add column plan_date date;
alter table list_items drop constraint list_items_plan_day_check;   -- plan_day dropped in cleanup
```

Why these choices:
- **The primary key `(household_id, date)` is the "one dinner per date" rule.** The database enforces it, not the client. Moving a dinner is an update of `date`. The composite foreign key to `plans(id, household_id)` stops a slot from pointing at another household's plan.
- **The list keeps its current shape.** One row per `(plan, key)` still works, and rows from two open plans with the same key already merge into one row by `buyKey` (`src/lists.ts:155`).
- **`ready_at`** is the anchor for shelf-life notes (3.1).

### 2.3 Shelf-life data (from the research)

The research is done and committed in the oar_configs repo at `alembic/data/shelf_life/`: `shelf_life.csv` (432 ingredients), `category_defaults.csv` (22 categories) and `README.md` (method, sources, conflicts, confidence). Meat and fish use typical Danish supermarket pack dates by the user's choice; the original research values are kept in the `.researched.csv` files. The seeding migration reads `shelf_life.csv` and `category_defaults.csv`.

```sql
create table ingredient_shelf_life (
  name              text primary key references ingredients(name) on update cascade on delete cascade,
  keeps_days        smallint not null check (keeps_days between 0 and 3650),
  storage           text not null check (storage in ('fridge', 'room', 'pantry', 'freezer')),
  ripens            boolean not null default false,
  ripe_keeps_days   smallint check (ripe_keeps_days between 0 and 365),
  unripe_keeps_days smallint check (unripe_keeps_days between 0 and 365),
  list_hint         text check (length(list_hint) <= 120),
  confidence        text not null check (confidence in ('high', 'medium', 'low')),
  sources           text not null,
  note              text,
  check (not ripens or (ripe_keeps_days is not null and unripe_keeps_days is not null))
);

create table category_shelf_life (
  category   text primary key,
  keeps_days smallint not null,
  storage    text not null check (storage in ('fridge', 'room', 'pantry', 'freezer')),
  rationale  text,
  sources    text
);
```

The columns match the CSV headers one to one.

What the columns mean, per the research README:
- `keeps_days` is the days after purchase that the item still has reliably good quality when stored as `storage` says.
- For fruit that ripens, `ripe_keeps_days` is how long a ripe one lasts, and `unripe_keeps_days` is how far ahead a hard one can be bought. The 20 ripening rows are the tomato family, avocado, mango, banan, pære, stone fruit, kiwi, melons and passionsfrugt.

Effective values come from one SQL function, `shelf_life(p_name text, p_category text)`, which returns `(keeps_days, ripens, ripe_keeps_days, unripe_keeps_days, list_hint)`:
- If the ingredient has a row, use it.
- Otherwise use the category row: `coalesce(i.keeps_days, c.keeps_days)`.
- With neither, return null, which means long-life and never noted.

The research checked that names match `ingredients.name` exactly. The migration should still fail loudly on any unmatched name rather than skip it.

`grocery_items` (`a1f3c9d2e7b4:301-315`) gets these five columns, plus the dinner date from `plan_slots`. Both shelf-life tables are readable by authenticated users and writable only by the service role, like `ingredients` (`a1f3c9d2e7b4:24`).

### 2.4 Migrating existing week plans
- Each dinner's date is the Monday of the plan's ISO week plus `day - 1`: `date = to_date(p.week, 'IYYY-"W"IW') + (s.day - 1)`. Check `to_date` on 2026-W01 and 2025-W53 first. Conflicts are impossible because the old schema had one plan per week and days 1..7.
- `ready_at`: for locked plans, use the plan's first date minus 1.
- `list_items.plan_date` is the Monday plus `plan_day - 1`.
- Settings: drop `settings.days`, which becomes the number of dinners. `vegDays`, `veganDays` and `pescDays` stay as counts per plan.
- Changelog, under Ændret: "Planer følger datoer i stedet for uger." and "Uge-fanen hedder nu Madplan."

### 2.5 RLS and realtime
- `plan_slots`: `household_id = my_household()` directly, with no join. Realtime can then filter on `household_id`; today it filters on `plan_id` (`src/usePlan.ts:128`).
- The chat edge function reads `plan_slots` with the user's client (`supabase/functions/chat/index.ts:80`), so the new policy applies there too.

## 3. Shelf-life notes (the only mechanic)

Everything lands on the Indkøb list when a plan is ready, as today. A row only gets an extra note when a dinner it serves is too far from the day you shop.

### 3.1 From which day
`shopDay = max(first dinner date - 1, ready_at)`.

- The day before the first dinner is the latest likely shopping day, and it matches the create flow's defaults (plan on Monday, start Wednesday, shop Tuesday). Counting from there means a note appears only when the item would not keep even if you shop as late as is reasonable. That keeps the notes rare.
- `ready_at` covers a plan made for tonight.
- Both are stored values, so notes do not drift as the days pass.

### 3.2 Rule
For each list row (an `Item` from `buildList`, `src/grocery.ts:277`, now carrying the dinner dates that need it), for each dinner date `d` with `k = d - shopDay`:

- **Long-life** (`keeps_days` null): no note.
- **Not ripening:** if `k > keeps_days`, the row is late for `d`.
- **Ripening:**
  - If the recipe line says hård, fast, grøn or umoden (green mango salad), treat the item as not ripening.
  - `k <= ripe_keeps_days`: fine, no note.
  - `ripe_keeps_days < k <= unripe_keeps_days`: buy it hard for `d`.
  - `k > unripe_keeps_days`: the row is late for `d`.
- **Frozen fish:** if the household has frozen fish turned on and the row is frozen (`frozenKeys`, `src/frozen.ts:35-42`, name ends in ", frost"), add no note.

Note text, added after the existing dish note from `dayLabel` (`src/lists.ts:315-319`, which becomes date-based: "man, tor: Lasagne, Fiskefrikadeller"). Only the earliest late or hard date is named:
- Late: "Til tor 17., holder ikke så længe"
- Hard: "Til lør 16.: køb den hård", or "Til lør 16.: køb dem faste" when `ingredients.family = 'tomat'`
- If every dinner on the row is hard, the date is dropped: "Køb den hård"

The note lives in `list_items.note`, which `planLines` already writes (`src/lists.ts:321-342`). `reconcile` already patches notes on unchecked rows (`src/lists.ts:375-377`). No new list fields or UI. The research's `list_hint` is not shown (Q8).

### 3.3 Where it is computed
- In a pure function `shelfNotes(items, shopDay, today)` in a new `src/shelf.ts`, called from `planLines`, with unit tests in the style of `grocery.test.ts`.
- `useGrocery` (`src/Grocery.tsx:76-81`) replaces its `dayOf` map with a date map.

## 4. Planner changes

Current behaviour that has to change:
- Slots are keyed by `day` 1..n, and neighbours are `Math.abs(s.day - day) === 1` (`src/planner.ts:36`).
- Variety only looks at the slots of the same week (`:39`, `:71`).
- Diet days are placed by position 1..`settings.days` (`weekDiets` at `:9-12`; `dietDays` in `supabase/functions/chat/diet.ts:30`).
- `resize` cuts days from the end (`:163-173`).
- `usePlan.create` refuses past weeks (`src/usePlan.ts:105`).
- `plan_candidates` excludes recipes from plans saved in the last 28 days (`p.updated_at > now() - 28 days`, `b9c5d3e7a2f8:69-74`).

New:
- **Dates replace day numbers.** `Slot` gets `date: string` (YYYY-MM-DD) and loses `day`. A helper `dayNo(date)` gives an epoch day number for arithmetic.
- **Context across plans.** `fillPlan`, `reshuffleDay`, `reshufflePart` and `replaceHidden` receive the plan's slots plus other plans' dinners from 7 days before the plan's first date to 7 days after its last date. These are read-only context: treated as kept and removed again before saving. Variety and protein spacing then work across plan boundaries.
- **Neighbours.** The previous and next dinner in date order count as neighbours when the gap is 2 days or less. Wednesday and Friday with Thursday skipped are consecutive dinners at home.
- **Diet days.** `planDiets(slots, settings)` maps dates to ordinals 1..n and calls `dietDays(n, counts, kept)` unchanged.
- **Recent recipes.** `plan_candidates` uses `s.date between current_date - 28 and current_date + 60` over locked plans, instead of `updated_at`. `p_exclude` still covers the plan being generated (`src/api.ts:169`).
- **Picking dates.** `resize` becomes `setDates(slots, dates)`. A date tapped off removes its dinner; if the dinner was kept (Behold), the app asks first. New dates get empty slots for `fillPlan`.
- **Behold (`locked`)** works as now, keyed by date. Past dinners are never reshuffled.
- **Actions:**
  - `moveDay` (`src/usePlan.ts:196`) keeps the drag-reorder of contents across the plan's dates.
  - New `moveTo(date, newDate)`: to a free date, the dinner moves (this may extend the plan). To a date taken in this or another plan, the two dishes swap.
  - New `addDates(planId, dates)` and `removeDate(date)`.
- **Chat.** `agent.ts` tools take `date` instead of `day` (`agent.ts:80`, `:263`), and the prompt lists "Dage der kan ændres: ons 9., fre 11." (`agent.ts:209`). `ChatChange.day` becomes `date` (`src/api.ts:229`).

## 5. UI

### 5.1 Main tab "Madplan"
- **Tab and route.** Label "Madplan" with the Calendar icon. In `route.ts`, tab id `madplan` and hash `#madplan`. `#uge` and empty hashes map to it.
- **Removed:** WeekNav and WeekTitle, `navWeeks` and `maxWeeksAhead`, "Denne uge"/"Næste uge", and the stored-week opening rule (`storedWeek` and `weekKey`).
- **Opening view.** The tab always opens scrolled to the plan holding tonight's dinner, or the next upcoming one. Nothing is remembered.
- **Phone, top to bottom:**
  - PageHeader "Madplan" with the bell.
  - Open plans (any dinner today or later), ordered by first date. Each plan has a header with "6.-12. dec, 7 middage", a status as today ("Forslag" while draft; "Klar" plus a link "Indkøbsliste" once locked), and a ⋯ menu ("Ønsker til planen", "Slet planen").
  - Inside a plan, one row per date from its first to its last dinner: a dinner card as today, headed "Søn 6." instead of "Dag 1"; a skipped date as a thin row "Tir 8. Ingen middag" with "Tilføj"; tonight's card marked "I aften".
  - Under the last dinner: "Flere dage". For a draft plan the plan tools follow as today: SettingsLine, "Nye forslag", "Planen er klar".
  - At the bottom: "Ny plan fra ons 16." (primary).
  - "Tidligere planer", collapsed: one line per past plan, "21.-27. nov, 7 middage, 5 af 7 bedømt". Tapping expands it read-only with stars and "Bedøm". The last 5 load first, then "Vis ældre".
- **Desktop.** The same plan groups. Inside each, dinners use today's grid, wrapping after 7. Skipped dates are narrow placeholder tiles.
- **Empty state.** "Ingen middage planlagt." with "Opret madplan".
- **Overlapping plans.** Plans are sorted by first date. A dinner added to a skipped date inside another plan's span joins that plan. The create strip starts after the last dinner, so overlap only happens on purpose.

### 5.2 Create flow ("Ny plan" sheet)
- **Date strip:**
  - Days shown as weekday letter plus date, with a quiet "uge 51" at each Monday.
  - It starts the day after the last planned dinner (or today), with 7 days preselected.
  - Tap a day to turn it off or on; arrows extend the strip to 28 days.
  - A date that already has a dinner shows the dish in small text. Picking it asks "Fre 18. har allerede Lasagne. Erstat den?" with "Erstat" and "Behold".
- **Wishes below the strip.** Veg, vegan and fish counts, time, avoid and include, folded into the SettingsLine summary. The "Dage" stepper goes away.
- **"Generér"** fills the chosen dates.
- **Saving.** A new RPC `save_plan_dinners(p_plan uuid, p_settings jsonb, p_slots jsonb, p_replace date[])` does everything in one transaction: delete the replaced dinners in other plans, upsert this plan's dinners, delete its dropped dates, and delete any plan left with no dinners. A date conflict not listed in `p_replace` raises a typed error, and the client then asks the replace question. This replaces the client-side upsert-then-delete in `savePlan`.

### 5.3 Adjusting
- **Dinner card or recipe sheet:** Behold, Nyt forslag and Find selv as today, plus "Flyt til en anden dag" (the date strip in single-select; a taken date swaps the dishes) and "Fjern middagen".
- **Skipped date:** "Tilføj" adds a dinner to the plan whose span holds the date (or the nearest earlier plan) and fills it.
- **"Flere dage":** adds the next free dates to the same plan.
- **Ready plans (Q6):** add, remove, move and swap work without "Ret i planen". `reconcile` updates only unchecked rows, and new items show as "N nye varer fra madplanen". "Ret i planen" stays as the way back to draft.

### 5.4 Shopping list
- **No change to the list UI.** One Indkøb list, also used for general household items.
- **Feed every plan that is ready and not entirely past, not just the plan on screen.** Today `usePlanFeed` runs only for the viewed week (`App.tsx:99`, `src/useLists.ts:247-258`), and that becomes visible once several plans are shown at once.
- **Row notes use dates ("man, tor: ...") plus the shelf-life note from section 3.**
- **The pantry step "Hvad har I allerede?"** is unchanged and runs per plan as rows arrive.

### 5.5 Ratings, Notifications, week numbers
- **Review prompts become per plan instead of per week.** A plan is due once its last dinner is past and the plan was ready. Text: "Hvordan var middagene 6.-12. dec?". The dismiss key becomes `review-dismissed-{household}-{planId}`. `useReviews` loads the last 8 past plans' dinners in one query, and `ReviewSheet` takes a plan id.
- **`hadInPlan(recipeId, beforeWeek)`** becomes `hadBefore(recipeId, today)` on `plan_slots.date < today`.
- **Delete copy** ("Slet planen for uge N") becomes "Slet planen (7 middage)?".
- **Week numbers** appear only as the quiet "uge 51" in the date strip.

## 6. Push reminders on top

Time zone is Europe/Copenhagen; add `households.dinner_time time default '17:30'`.

| Reminder | When | Text (example) | Source |
|---|---|---|---|
| Thaw | 20:00 the evening before | "I morgen: tø laksen op." | frozen rows and the thaw recipes for that date (`thawRecipes`, `src/frozen.ts:44-46`) |
| Pre-prep | `dinner_time` minus `pre_prep_minutes`; 720 or more: 20:00 the evening before; 1440·n: 20:00 n days before; less than 720: the same day, rounded to the half hour | "I morgen: læg kikærter i blød." | `recipes.pre_prep_minutes` and `pre_prep_note` |
| Plan starts (Q10) | 18:00 the day before the first dinner, only if the plan's rows are still unchecked | "I morgen starter madplanen. 18 varer på listen." | plan dates and list rows |
| Someone added to a list | immediately | "Mette satte mælk på Indkøb." | `list_items` insert (already in the Lister plan) |

Infrastructure still missing (the Lister plan's phase 5, `docs/plans/indkob.md`, only names the reminders):
- **Subscriptions.** A `push_subscriptions(user_id, household_id, endpoint, p256dh, auth, created_at)` table with owner RLS. VAPID keys go in Supabase secrets.
- **Service worker.** The PWA uses vite-plugin-pwa's generated worker (`vite.config.ts:36-56`). Push needs `strategies: 'injectManifest'` with a custom worker that handles `push` and `notificationclick` (opening `#madplan` at the date).
- **Sender:** a SQL function `due_reminders(p_from, p_to)` that computes reminders from dates; an edge function `send-reminders` run by `pg_cron` every 15 minutes; a `sent_reminders(kind, ref, date)` dedupe table. Nothing is queued ahead, so moving a dinner moves its reminders.
- **Settings.** Per-user on/off per kind (thaw and pre-prep, plan start, list changes), and dinner time per household, under Indstillinger.
- **iPhone.** Push only works when the app is installed on the home screen. Show "Føj til hjemmeskærm for at få påmindelser" when not standalone.
- **Permission.** Ask only after "Slå påmindelser til", never on load.

## 7. Phased delivery

Every push to `main` deploys, so each phase must ship on its own. The riskiest assumptions go first: (a) shelf-life notes would be noisy; (b) the migration loses or shifts data; (c) grouping by plan without week numbers confuses people.

**Phase 0: Count the notes (no user change).** Write `src/shelf.ts` with `shelfNotes` and tests, using the research CSVs as fixtures. A read-only script runs it over every existing locked plan, using dates from the 2.4 rule and `shopDay` from 3.1, and reports per plan the rows with a "holder ikke" note, the rows with "køb den hård", and the top 20 ingredients causing notes. Acceptance: the median 7-dinner plan has 2 or fewer "holder ikke" notes, and the top causes are plausibly perishable. If not, adjust the anchor or hide notes for `confidence = 'low'` before building any UI.

**Phase 1: Dates under the hood.** Migration 2.2 and 2.4. The client reads and writes dates. The UI still shows weeks (derived from dates) and "Dag n". The chat keeps `day` in sync. Acceptance: every existing plan renders the same as before; a second dinner on a used date fails in SQL; the shopping list is unchanged; `plan_slots` row counts match; tests pass.

**Phase 2: Dated plans on the Madplan tab.** Everything visible from section 5 except adjusting: 5.1, the 5.2 create flow and RPC, feeding all ready plans (5.4), and plan reviews (5.5). Section 4's planner context, neighbours and recent window. Chat on dates. WeekNav removed. `#madplan`. Acceptance: planned on a Monday, a plan for Wednesday to Sunday the week after, with Thursday and Tuesday off, shows 10 dinners in one group with two "Ingen middag" rows; a new plan defaults to the day after the last dinner; picking a taken date asks to replace; two ready plans both feed the list; past plans collapse; review prompts name date ranges. Changelog and a release.

**Phase 3: Adjusting.** Move, add and remove a dinner, "Flere dage", and changes to ready plans without unlocking. Acceptance: after each action there is at most one dinner per date; only unchecked rows change; new items show as "nye varer".

**Phase 4: Shelf-life notes.** Seed the tables from 2.3. `shelf_life()`, extra `grocery_items` columns, and notes in `planLines`. Acceptance: koriander for a dinner 5 days after `shopDay` reads "Til ..., holder ikke så længe"; avocado 5 days out reads "køb den hård"; tomatoes read "køb dem faste"; a household with frozen fish gets no fish notes; phase 0's counts hold on live data.

**Phase 5: Push.** Section 6 infrastructure, then thaw and pre-prep, then plan start, then list changes. Acceptance: a reminder arrives once, at the right local time; moving the dinner moves it; turning a kind off stops it; it works in an installed iPhone app.

**Phase 6: Cleanup.** Drop `plans.week`, `plan_slots.day` and `list_items.plan_day`. Delete the week helpers in `src/week.ts` and `src/WeekNav.tsx`.

## 8. Open questions (each with a recommended answer)

1. **Dinner time for reminders?** Recommend one household setting, default 17:30, with no times per dinner.
2. **Ripening fruit: note "køb den hård" for later dinners?** Recommend yes. Trust `unripe_keeps_days` as researched.
3. **Neighbour rule over skipped days?** Recommend that a gap of 2 days or less counts as neighbours.
4. **Can past dinners be edited?** Recommend only rate and remove; no shuffle or move.
5. **Week numbers anywhere?** Recommend only the quiet "uge 51" in the date strip.
6. **Can a ready plan be changed without "Ret i planen"?** Recommend yes for add, remove, move and swap, since only unchecked rows change. Keep "Ret i planen" for going back to draft.
7. **Shelf-life anchor?** Recommend `max(first dinner - 1, ready_at)` (3.1). Revisit if phase 0 shows noise.
8. **Show the research's storage tips (`list_hint`, e.g. "Opbevares ikke i køleskab") on list rows?** Recommend not yet. Store them for later.
9. **Late fish in households without frozen fish: "Til tor 17.: køb den frossen" instead of "holder ikke så længe"?** Recommend yes, for fish in `soldFrozen` (`src/frozen.ts:4-9`).
10. **"I morgen starter madplanen" push?** Recommend yes, in phase 5 after thaw and pre-prep.
11. **Should a late item get its own list row with its own amount?** Recommend no. One row per ingredient per plan, with the note.
12. **Date strip length?** Recommend 28 days and no cap on dinners.
13. **Learn the household's shopping weekday to pick defaults?** Recommend no.
14. **Use low-confidence rows (83 of 432) for notes?** Recommend yes. Phase 0 shows whether they add noise.

## 9. What we would not do
- **A shopping-trip entity** (indkøb dates, statuses, trip suggestions, per-trip list filters): the plan already is what people shop for together, and a note on the row covers late perishables.
- A month or calendar grid view; the grouped plans are the calendar.
- Lunches, or more than one dinner per date.
- A second list for plan items, or per-store routing.
- Fridge inventory or leftover tracking.
- Per-household shelf-life overrides, or learning from what spoiled.
- Learning the shopping weekday, or reading the device calendar.
- Planning on the server; the planner stays in the client.
- Keeping week-based compatibility code or old client state (UAT allows the break).
- Time zones other than Europe/Copenhagen.
- Push before phase 2 is stable; a reminder on the wrong date is worse than none.
- Freezing advice beyond the existing frozen-fish setting.
- Prices.

## 10. Phase 0 findings (2026-12-06)

Full report: `docs/plans/datoer-phase0-report.md`. Code: branch `shelf-phase0` (`src/shelf.ts`, `src/shelfData.ts`, tests, `scripts/shelf-report.ts`), not merged.

**Verdict: acceptance fails, and the notes are right, not noisy.** With one shopping trip, a 7-dinner plan really has about 6-7 perishable rows that will not keep until their dinner.

- Live data is too thin: 2 locked plans, both from one household with frozen fish on, none with 7 dinners (4 dinners: 0 "holder ikke"; 6 dinners: 6).
- 200 synthetic 7-dinner plans (random mains from `recipe_browse`, no planner weighting): median "holder ikke" 7 (6 with frozen fish); only 1-3% of plans meet the bar of 2 or fewer. "Køb den hård" median 1.
- Levers: hiding `confidence = 'low'` changes nothing (Q14 can stay yes); anchor +1 day gives median 5, -1 day gives 10. Neither reaches the bar.
- Top causes, all plausibly perishable: koriander, kylling, oksekød, tomat (hard), svinekød, avocado, dild, laks, agurk, spinat, broccoli. Meat alone is about 1 note per plan.

**The premise in section 3 ("late items are rare") is wrong.** Options when revisiting, none chosen:
- Accept the count and group notes per dinner ("Til lør.: 3 varer holder ikke"): about 4 dinners in a typical plan instead of 7 rows; meat and fish could say "læg i fryseren".
- Hide meat notes.
- Drop shelf-life notes and build only dated plans plus reminders.
- Reconsider a second shopping trip (rejected earlier as over-engineered).

**Decided on 2026-12-06, apply when building:**
- Meat category default raised from 2 to 4 days to match the pack-date choice; rows added for spegeskinke (30) and ostepølse (10). Done in the shelf-life CSVs in oar_configs.
- Frozen fish: only fish the app suggests buying frozen (`frozenKeys`) is exempt; fresh fish still gets notes. The Phase 4 acceptance line "a household with frozen fish gets no fish notes" is wrong and should read "no notes for fish bought frozen".
- Unripe fruit keeps longer: a line asking for green, hard or unripe fruit gets ripening days plus ripe days, instead of the ripe `keeps_days` the 3.2 rule currently uses.

**Small gaps found:** `oksuppe` (from "oksesuppe", 2 recipe lines) is filed under category meat instead of with the broths in spice; the analysis treats late over hard when one row has both.

## 11. Decisions for the build (2026-12-07)

- **Dinner time:** one household setting under Indstillinger, default **18:00** (replaces Q1's 17:30). Reminders are timed from it.
- **Ready plans:** changed **only via "Ret i planen"** (replaces Q6's recommendation). A ready plan is locked until reopened; phase 3's "changes to ready plans without unlocking" is dropped.
- **Past dinners:** rate and remove only (Q4 as recommended).
- **Push reminders, each can be turned off per person:** thaw, pre-prep, "I morgen starter madplanen", and **"someone in the household changed the meal plan"**.
- **List-change notifications:** bundled per shared list, e.g. "Signe tilføjede 3 varer til Indkøb", sent after about 10 minutes of quiet so a shopping session becomes one push. Never for your own changes or private lists. **On by default**, can be turned off per person.
- **To scope after this build (owner asked to be reminded):** thawing for meat the household freezes itself: minced meat bought in bulk and frozen in 400-500 g portions, and frozen boxes of mixed cuts bought on offer and used over months. Today's frozen-fish setting only covers fish the app suggests buying frozen.
- Other open questions in section 8 take their recommended answers unless revisited (Q3 neighbours over gaps of 2 days or less, Q5 only "uge 51" in the date strip, Q12 28-day strip, Q13 no shopping-weekday learning). Q2, Q7, Q8, Q9, Q11, Q14 belong to the parked phase 4.
- **Rating per dinner replaces the collected end-of-plan review (supersedes 5.5's first bullet):** each adult is asked about their own rating of that night's dinner (main and side). Push 2 hours after dinner time (20:00 with the 18:00 default), a new per-person push type that can be turned off. If unanswered, a card sits at the top of the Madplan tab the next morning; before phase 5 only the in-app card exists. The card offers stars, an optional comment, and "Spring over". There is **no "we didn't have it" that removes the dinner**: plans slip (illness, a takeaway night), so nothing is removed automatically. If the dinner moved, the household moves it via "Ret i planen" (phase 3) and the prompt follows the new date; otherwise the prompt just expires after the morning and the dinner stays unrated. The end-of-plan review button goes away; unrated past dinners can still be rated on the finished plan ("Tidligere planer"). Dismissal is per person per dinner.
- **"Skub en dag" in "Ret i planen" (phase 3):** pushing a dinner one day ahead moves it and every later dinner in the plan to the next dinner day. Free days inside the plan are kept free (they are deliberate, e.g. out with friends on Thursdays), so the chain never fills a gap; the last dinner moves to the first free day after the plan's last dinner, and the plan grows by that day. If that day already belongs to the next plan, the push is refused with a short message. Uncooked dinners that are never moved stay in the plan and count as eaten for the repeat block (owner accepted).
- **One-off date override in the phase 1 migration:** plan `04b04251-c42f-42e9-aee1-9ac0b60eaa5f` (2026-W50, locked, 6 dinners, the owner's household) started on a Sunday and skips Thursday. Map its days explicitly instead of by the 2.4 rule: dag 1 = 2026-12-06, dag 2 = 12-07, dag 3 = 12-08, dag 4 = 12-09, dag 5 = 12-11, dag 6 = 12-12 (Thursday 12-10 free). Its `list_items.plan_date` follows the same mapping, and `ready_at` = 2026-12-05. If the migration runs after 2026-12-12, the override still applies (the dinners are then in the past).

### Decisions made while building phase 2 (2026-12-07)

- **Rating card has no cutoff (owner decision, supersedes the morning expiry above):** a dinner is asked about from dinner time + 2 hours and waits until the person rates it fully (main, and side if any) or skips it. Dinners in plans that have ended count too, so nothing expires when a plan ends; removed dinners don't. The card shows one dinner at a time, newest first, with "1 af 3" when more are waiting, and the heading says "i aften" (no suffix), "i går" or the date. "Spring over" is stored per person per date in a new table `rating_prompt_skips`, not localStorage, so it holds across devices and phase 5's push can skip people who already answered or skipped.
- **Dinner time** is `households.dinner_time`, default 18:00, picked in half hours from 16.00 to 22.00 under Indstillinger > Madplan > Aftensmad.
- **Replacing a taken date** in the create flow only works for dinners in draft plans from today on. Dates in a ready plan or in the past show their dish but cannot be picked; `save_plan_dinners` enforces the same (error `MP423`). A taken date not listed in `p_replace` raises `MP409` with the dates.
- **`save_plan_dinners(p_plan, p_status, p_settings, p_slots, p_replace)`** also takes the status, keeps `plan_slots.day` equal to the dinner's number in its plan and `plans.week` equal to the ISO week of its first dinner, so older cached clients and the old chat function keep working until phase 6.
- **The date strip** is a calendar grid, Monday first, starting at today, so dates already planned can be seen and replaced. It shows two weeks after the default start and grows a week at a time to four weeks after it, with 7 days preselected from the default start.
- **Past dinners inside an open plan** show stars or "Bedøm"; "Fjern middagen" is in the recipe sheet for past dinners of draft plans and of plans under "Tidligere planer". A ready plan is never changed without "Ret i planen".
- **Chat** belongs to the earliest open draft plan when there are several drafts.
- **Desktop layout:** a plan wraps after 7 dinners; free dates are narrow tiles from 1180 px. Drag to reorder only works in a draft plan with no free dates, no past dinners and at most 7 dinners; phase 3's move replaces it.
- **List row notes** name dinners by date ("man 7. og tor 10.: Lasagne, Chili"); the group-by-recipe view keys cards on `list_items.plan_date`. Rows written before keep their date but lose the dish in the card title until the plan updates them.
- **Planner:** `Slot.day` is now the epoch day number of `Slot.date` (not removed as 4 suggested), so the planner's date arithmetic and keys stay numeric. Context is other plans' dinners from 7 days before to 7 days after, passed separately to the planner and never saved.
- "Flere dage" and "Tilføj" on a free date are left for phase 3.

- **Rating card window (2026-12-07, replaces "no cutoff"):** the card asks about a dinner for 7 days after its date, the span in which you still remember how it tasted and which covers a weekly planning rhythm. Older unrated dinners are rated from "Tidligere planer".

### Decisions made while building phase 5 (2026-12-08)

- **Kinds:** `thaw`, `prep`, `start`, `plan`, `rating`, `list`, all on by default; a person's switched-off kinds live in `push_prefs.off`. Devices are `push_subscriptions` rows keyed by endpoint; the household comes from membership at send time, not from the row.
- **Only ready plans** get thaw, pre-prep and plan-start reminders; rating prompts follow every dinner, like the in-app card.
- **Timing lives in TypeScript** (`supabase/functions/send-reminders/reminders.ts`, tested with vitest). The SQL function `reminder_inputs(p_now)` returns dinners, plans and changes as they are now, so moving a dinner moves its reminders. A reminder goes out on the first run after its time and is dropped after 3 hours; same-day pre-prep is never sent after dinner time.
- **Plan changes** are pushed for ready plans someone else saved, after 10 quiet minutes: "Signe lavede en madplan" the first time, then "Signe ændrede madplanen". `plans.updated_by` records who saved.
- **List changes** count only items others typed in (not plan rows), on shared lists, after 10 quiet minutes, looking back at most 6 hours and never before the person turned reminders on.
- **Dedupe:** `sent_reminders(user_id, kind, ref)`; the sender claims rows with insert-on-conflict-do-nothing before sending, so overlapping runs never double-send. A failed send is not retried.
- **Web Push** runs on WebCrypto (RFC 8291 aes128gcm and VAPID) with no push library; the cron call authenticates with a shared `CRON_SECRET` header.
