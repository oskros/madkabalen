# Datoer og indkøb

Goal: a meal plan is a set of dinners on real dates, grouped by the shopping trip that feeds them, not one plan per ISO week with dag 1-7. This makes room for push reminders (thaw, pre-prep, shopping day), which need a date on every dinner.

Status: design, not built. The app is in UAT (`AGENTS.md`), so data shapes may break. Old week plans are migrated once and there is no compatibility layer.

The Week.tsx and Lists.tsx refactor lands first: shared PageHeader and TabBar, RecipeSheet in its own file, Lists split into ListRows and ListSheets. References below to "Week.tsx" or "Lists.tsx" mean wherever that code lives after the refactor.

## 1. Concepts and words

| Concept | Danish UI word | What it is |
|---|---|---|
| Dinner | **middag** | One dinner on one date: a main dish, maybe a side. At most one per date per household. |
| Shopping trip | **indkøb** | A date when the household shops. It covers the dinners from its date up to the day before the next indkøb. |
| Plan | **plan** | The dinners you made in one go, with their wishes (ønsker) and chat. Mostly internal; users see it only in "Ny plan" and "Ønsker til planen". |
| Shopping list | **Indkøb** list (exists) | The default list. Plan items land on it, tagged with their indkøb. |

How they relate:
- A plan has many dinners. A dinner belongs to exactly one plan.
- Dinners are grouped by indkøb from dates alone: a dinner belongs to the latest indkøb dated on or before it. There is no stored link from dinner to shop, so changing a shop's date or deleting a shop regroups everything with no bookkeeping.
- An ingredient row on the list belongs to one indkøb. A single dinner can draw from two shops: rice from the first, fish from the second.
- A plan can span two shops (a long plan with a second shop), and one shop can cover dinners from two plans (after "Flere dage", or two short plans).

The UI says "indkøb", never "indkøbstur". Shopping is expressed with the verb: "Handl igen tor 17.", "Én gang er nok".

Copy rules: terse, sentence case, no em dashes. Dates are written "ons 16. dec", with the month dropped when it's obvious ("ons 16."). Relative words: "I aften", "I morgen", and weekday names for the next 6 days.

Statuses on an indkøb group:
- **Forslag**: some of its dinners belong to a plan that isn't ready.
- **På listen**: every dinner is ready, the rows are on the list, and nothing is bought yet. Shows "12 varer".
- **Handlet**: `shopped_at` is set.
- **Foreslået**: a suggested shop the user hasn't accepted. Drawn as a dashed header, never stored.
- **I dag**: an accent on top of the status when the shop date is today.

## 2. Data model

### 2.1 Today (what the design relies on)
- `plans(id, household_id, week text 'YYYY-Www', status draft|locked, settings jsonb, updated_at)`, unique `(household_id, week)` (`a1f3c9d2e7b4:41-49`).
- `plan_slots(plan_id, day 1..7, main_id, side_id, locked)`, primary key `(plan_id, day)` (`a1f3c9d2e7b4:51-58`).
- `list_items.plan_id`, `plan_day smallint check 1..7` (`d3a9f1c5e7b2:51-52`). Unique index `(list_id, plan_id, key) where plan_id is not null` (`f2b6d8a4c9e1:30`).
- RLS on `plan_slots` joins `plans` (`a1f3c9d2e7b4:105-107`).
- Client: `savePlan` upserts plan by `(household_id, week)`, then deletes slots with `day > slots.length` (`src/api.ts:123-141`). `loadPlan(week)` (`src/api.ts:101-121`). `savedWeeks` (`src/api.ts:83-85`).

### 2.2 New shape

```sql
-- plans: no longer tied to a week
alter table plans add constraint plans_id_household unique (id, household_id);
alter table plans alter column week drop not null;           -- dropped in the cleanup phase
alter table plans drop constraint plans_household_id_week_key;
alter table plans add column created_at timestamptz not null default now();

-- plan_slots: a dinner on a date
alter table plan_slots add column household_id uuid, add column date date;
-- backfill (2.4), then:
alter table plan_slots alter column household_id set not null, alter column date set not null;
alter table plan_slots drop constraint plan_slots_pkey;
alter table plan_slots add primary key (household_id, date);  -- the "one dinner per date" rule
alter table plan_slots add foreign key (plan_id, household_id) references plans(id, household_id) on delete cascade;
alter table plan_slots drop constraint plan_slots_day_check;  -- day kept nullable until cleanup, then dropped
alter table plan_slots alter column day drop not null;
create index plan_slots_plan_idx on plan_slots (plan_id, date);

-- shops: a shopping date
create table shops (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  date         date not null,
  shopped_at   timestamptz,
  one_trip     boolean not null default false,  -- "Én gang er nok": stop suggesting a second shop for the dinners it covers
  created_at   timestamptz not null default now(),
  unique (household_id, date)
);

-- list rows belong to a shop
alter table list_items add column shop_id uuid references shops(id) on delete cascade,
                       add column plan_date date;          -- first dinner date needing the item (replaces plan_day)
alter table list_items drop constraint list_items_plan_day_check;
drop index list_items_plan_line;
create unique index list_items_shop_line on list_items (list_id, shop_id, key) where shop_id is not null;
```

Why these choices:
- **The primary key `(household_id, date)` is the rule itself.** One dinner per date across all plans is enforced by the database, not the client. Moving a dinner is an update of `date`. The composite foreign key to `plans(id, household_id)` stops a slot from claiming another household's id.
- **One shop per date.** Two trips on the same day are pointless, and the unique key keeps the "latest shop on or before d" lookup unambiguous.
- **No `shop_id` on dinners**, because grouping is derived (section 1). Merge and split are then just "delete a shop" and "add a shop".
- **Status stays on `plans`** (draft or locked) in this design. A shop's display status is derived (section 1) plus `shopped_at`.
- **`list_items.plan_id` is kept** so a dish swap can still find its rows during the transition. Reconcile is keyed by `shop_id`.

### 2.3 Shelf-life data (researched table, values are placeholders)

A separate research agent is building the sourced table. This design fixes only its shape and how it's used.

```sql
create table ingredient_shelf_life (
  ingredient_name text primary key references ingredients(name) on update cascade on delete cascade,
  storage      text not null check (storage in ('fridge', 'room', 'pantry', 'freezer')),
  fridge_days  smallint check (fridge_days between 0 and 365),
  room_days    smallint check (room_days between 0 and 365),
  ripens       boolean not null default false,
  ripe_days    smallint,   -- keeps this many days once ripe (in its storage)
  unripe_days  smallint,   -- days a hard one needs to become ripe
  hint         text check (length(hint) <= 60),   -- shown on the list row, e.g. "Opbevares ikke i køleskab"
  source       text,       -- citation from the research
  note         text,
  reviewed_at  date
);

create table category_shelf_life (
  category    text primary key,   -- ingredient category: vegetable, fruit, bread, meat, fish, chilled, cheese, dairy, egg, frozen, grain, legume, nut, preserved, spice, oil, other, drinks, ...
  storage     text not null check (storage in ('fridge', 'room', 'pantry', 'freezer')),
  fridge_days smallint,
  room_days   smallint
);
```

Effective keep, in one SQL function `shelf_life(p_name text, p_category text)` returning `(keeps_days, ripens, ripe_days, unripe_days, hint)`:
- **Ingredient row present.** Days come from its `storage`: `fridge` gives `fridge_days`, `room` gives `room_days`, `pantry` and `freezer` give null (unlimited).
- **Otherwise the category row** in the same way.
- **Otherwise null** (treated as long-life).
- **"Opbevares ikke i køleskab" is the researcher's call.** Storage at room temperature (basilikum is the user's example) is a storage choice, so the researcher sets `storage = 'room'` and writes the hint. No code knows about specific herbs.

`keeps_days` means the largest allowed gap between shop date and dinner date: shop Saturday, keeps 2, so Monday's dinner is fine. The dinner on the shop's own date always fits.

Placeholder category defaults, to replace with the research. The groups follow `storeGroups` in `src/lists.ts:79-93`.

| Store group | Categories | Placeholder |
|---|---|---|
| produce | vegetable, fruit | fridge 5 |
| bread | bread | room 2 |
| meat | meat | fridge 2 |
| meat | fish | fridge 1 |
| chilled | chilled | fridge 5 |
| cheese | cheese | fridge 14 |
| dairy | dairy 7, egg 21 | fridge |
| frozen | frozen | freezer (unlimited) |
| pantry | grain, legume, nut, preserved, spice, oil, other | pantry (unlimited) |
| drinks, household, personal, kids, tools | | pantry (unlimited) |

The research table should cover, at least, the ingredients that most often force or prevent a second shop:
- Fast herbs and the hardier ones, with the right storage (the user notes persille and mynte keep about a week, basilikum at room temperature, koriander and dild go quickly).
- Leafy greens, mushrooms, berries, sprouts.
- Ripening fruit: avocado, mango, pære, fersken, nektarin, banan, kiwi.
- Minced and whole meat, poultry, fresh fish, shellfish, smoked fish.
- Fresh cheeses: mozzarella, burrata, ricotta.
- Long keepers that should not push anything: kartoffel, løg, gulerod, kål, citrus, æble, ingefær, squash, græskar.
- Bread: fresh, rugbrød, tortilla.

`grocery_items` (`a1f3c9d2e7b4:301-315`) is replaced by `dinner_lines(p_from date, p_to date)`. It returns today's columns plus `date`, `keeps_days`, `ripens`, `ripe_days`, `unripe_days` and `hint`. RLS: both shelf-life tables are readable by authenticated users and writable only by the service role, like `ingredients` (`a1f3c9d2e7b4:24`).

### 2.4 Migrating existing week plans
- Dinner date: `date = to_date(p.week, 'IYYY-"W"IW') + (s.day - 1)`, which is the Monday of the ISO week plus n-1. Check `to_date` with the ISO pattern on a test row first, for example 2026-W01 and 2025-W53. The old unique week and the 1..7 day range mean no date conflicts are possible.
- One shop per plan that has slots: `date = min(slot date) - 1`, the Sunday before. Set `shopped_at = now()` when the plan's last date is before today. Current and future locked plans become "På listen", drafts stay "Forslag".
- `list_items.shop_id` comes from the plan's shop. `plan_date = Monday + plan_day - 1`.
- Settings: drop `settings.days`, which is now derived from the dinner count. Keep `vegDays`, `veganDays` and `pescDays` as counts per plan.
- Changelog under Ændret: "Planer følger datoer i stedet for uger." and "Uge-fanen viser middage samlet efter indkøb."

### 2.5 RLS
- `plan_slots`: `household_id = my_household()` directly, with no join. Faster, and realtime can filter on `household_id` (today it filters on `plan_id`, `src/usePlan.ts:128`).
- `shops`: the "own household" policy, as on `shopping_lists` (`d3a9f1c5e7b2:125`). Add `shops` to the `supabase_realtime` publication.
- `plan_candidates`, `dinner_lines` and `recipe_cards` stay security definer and keep their `my_household()` guard.
- The chat edge function reads `plan_slots` with the user's client (`supabase/functions/chat/index.ts:80`), so the new policy applies there too.

## 3. Algorithms

All pure TypeScript in a new `src/shops.ts`, tested like `grocery.ts`. The server only stores dates.

### 3.1 Grouping dinners into shops
`groupOf(dinnerDate) = shops.filter(s => s.date <= dinnerDate).maxBy(date)`. A dinner with no shop on or before it (cannot happen after create, but can after a delete) shows in a group headed "Mangler indkøb" with a "Handl ons 16." button.

### 3.2 Assigning ingredients to shops
Input:
- Needs: `{key, date, amount, keeps, ripens, ripe_days, unripe_days, frozen}` per recipe line, after the frozen-fish swap (3.4).
- The household's open (not handlet) shops, plus any suggested ones.

Rule: each need goes on the **earliest** shop `s` with `s.date <= date` and `date - s.date <= keeps`, where null means unlimited. Earliest means:
- one pack of carrots instead of two,
- the second trip stays small (only what would not keep),
- long-life and pantry items fall on the first shop with no special case.

Then merge per `(shop, key)` with today's `buildList` and `combineMeasures` (`src/grocery.ts:277`, `:213`). `Item.days` becomes `Item.dates`. The row note becomes "man, tor: Lasagne, Fiskefrikadeller" in place of "dag 1 og 3" (`dayLabel`, `src/lists.ts:315-319`).

Needs with no shop that fits are "uncovered" and feed 3.3. Shops that are handlet are left out, except for needs dated before the next open shop: those can only go on a handlet shop and show up as "N nye varer til i aften".

Ripening fruit, for a need at offset `k = date - shop.date`:
- If the recipe line says hård, fast, grøn or umoden (green mango salad): treat it as not ripening and use `keeps_days`.
- `k <= ripe_days`: buy ripe.
- `unripe_days <= k <= unripe_days + ripe_days`: buy hard. It fits the same shop, so no second trip.
- `ripe_days < k < unripe_days`: buy "næsten moden". It fits.
- `k > unripe_days + ripe_days`: uncovered.
- The word "moden" in the recipe line only confirms the fruit must be ripe on the day. A hard fruit bought `k >= unripe_days` ahead satisfies it.
- List text: if every part of a row has the same ripeness, add a name suffix like the frost suffix (`src/lists.ts:323`): "Avocado, hård", "Mango, moden". If mixed, put it in the note: "2 modne til man, 2 hårde til lør". The storage `hint` from 2.3 is appended to the note.

### 3.3 When to suggest a second shop, and on which date
- Uncovered needs are intervals `[date - keeps, date]`, where a shop inside the interval covers the need. Shops must also fall after the last existing open shop on or before `date`.
- Minimum shops is the standard interval-stabbing greedy. Sort the uncovered intervals by right end. Take the earliest uncovered right end `d*` (the first dinner that would spoil) and cover every interval that contains a point in `[max(left ends covered), d*]`. Repeat. This gives the fewest trips.
- Date for each new shop: the day before `d*` if it is still inside every interval it covers and not before today, otherwise `d*` itself.
- After placing new shops, rerun 3.2 so items that keep still go on the first shop.
- **No suggestion when:**
  - the covering shop has `one_trip`;
  - the only uncovered items have a freezer fallback (3.4) and the household chose one trip;
  - every uncovered need is a long-life item (that would be a data bug; log it).
- The suggestion shows what drives it: "Laks og dild holder ikke til lør. Handl igen tor 17.?" with buttons "Handl igen tor 17." (creates the shop) and "Én gang er nok" (sets `one_trip` on the earlier shop).
- With `one_trip`, overflow items stay on the first shop with a note:
  - meat and fish: "frys til lør", which creates a thaw reminder (section 6);
  - others: "holder måske ikke til lør".

### 3.4 Frozen fish and pantry check
- **Frozen fish (`households.frozen_fish`).** `frozenKeys` (`src/frozen.ts:35-42`) already turns fish into ", frost" rows with category `frozen`. Category `frozen` has freezer storage (unlimited), so frozen fish never forces a second shop. The thaw set (`thawRecipes`, `src/frozen.ts:44-46`) becomes date-based: thaw the evening before the dinner date.
- **"Hvad har I allerede?" per shop.** Plan rows land as waiting rows tagged with their shop, as today (`useLists.ts:238`, `pending: true`). The pantry step and the "N nye varer fra madplanen" banner cover only the next open shop. Later shops' rows wait until their shop is next, so you aren't asked about Thursday's dild on Saturday.
- **"Har" carries over.** A key marked "Har" (`have_at`) on a shop within the last 14 days starts as "Har" on the next shop. Today `startsAsHave` (`src/lists.ts:350`) only covers staples and equipment.

## 4. Planner changes

Current behaviour that has to change:
- Slots are keyed by `day` 1..n. Neighbours are `Math.abs(s.day - day) === 1` (`src/planner.ts:36`). Variety looks only at slots in the same week (`:39`, `:71`). Diet days are placed by position 1..`settings.days` (`weekDiets`, `:9-12`, and `dietDays` in `supabase/functions/chat/diet.ts:30`). `resize` cuts days from the end (`:163-173`). `usePlan.create` refuses past weeks (`src/usePlan.ts:105`).

New:
- **Dinners keyed by date.** `Slot` gets `date: string` (YYYY-MM-DD) and loses `day`. A helper `dayNo(date)` turns a date into an epoch day number for arithmetic.
- **Context dinners.** `fillPlan`, `reshuffleDay`, `reshufflePart` and `replaceHidden` take the plan's slots plus the other plans' dinners from first date minus 7 to last date plus 7, as read-only context, treated as locked and stripped before saving. So variety covers the dinners around the plan's dates, across plan boundaries.
- **Neighbours.** The previous and next dinner in date order, when the gap is 2 days or less.
- **Diet days.** `planDiets(slots, settings)` maps dates to ordinals 1..n and calls `dietDays(n, counts, kept)` unchanged.
- **Recent exclusion.** `plan_candidates` swaps `p.updated_at > now() - 28 days` (`b9c5d3e7a2f8:69-74`) for `s.date between current_date - 28 and current_date + 60`, plus `p_exclude` for the plan being generated. Only dinners of locked plans count, as today.
- **`resize` becomes `setDates(slots, dates)`.** Dates tapped off remove their dinner (asking first if it's kept), and new dates get empty slots for `fillPlan`.
- **Behold (`locked`) works as before**, keyed by date. Dinners in the past are never reshuffled; they can only be rated or removed.
- **Adjusting:**
  - `moveDay` (`src/usePlan.ts:196`) keeps its drag-reorder of contents across the plan's dates.
  - New `moveTo(date, newDate)`: a free date moves the dinner and may extend the plan; a date taken in this or another plan swaps the two dishes.
  - New `addDates(planId, dates)` and `removeDate(date)`.
- **Chat.** `agent.ts` tools take `date` instead of `day` (`agent.ts:80`, `:263`), and the prompt lists "Dage der kan ændres: ons 9., fre 11." (`agent.ts:209`). `ChatChange.day` becomes `date` (`src/api.ts:229`).

## 5. UI

### 5.1 Main tab (today "Uge")
- **Tab.** Label "Plan" (Q1), Calendar icon. Hash `#plan`, with `#uge` as an alias in `parseHash`.
- **Removed.** WeekNav and WeekTitle, `navWeeks` and `maxWeeksAhead`, "Denne uge"/"Næste uge", and the stored-week opening rule (`storedWeek` and `weekKey`).
- **Opening view.** The page always opens scrolled to the group holding today's dinner, or the next upcoming dinner.
- **Phone layout, top to bottom:**
  - PageHeader "Plan" with the bell.
  - **Open groups in date order.** Header row: "Indkøb lør 5. dec", status chip, "12 varer" linking to the list filtered to that shop, and a ⋯ menu ("Skift dato", "Slå sammen med forrige", "Slet indkøb").
  - **Inside a group, one row per date from its first to its last dinner:** a dinner card as today with "Søn 6." instead of "Dag 1"; a date with no dinner is a thin row "Tir 8. Ingen middag" with a "Tilføj" link; tonight's card is marked "I aften".
  - **Suggested shop.** A dashed header between dinners: "Foreslået: handl igen tor 17." with the two buttons from 3.3.
  - **Bottom.** "Ny plan fra ons 16." (primary). For a draft plan the plan tools sit here as today.
  - **"Tidligere indkøb", collapsed.** One line per past group: "Indkøb 21. nov, 7 middage, 5 af 7 bedømt". Tapping expands it read-only with stars. Load the last 5 groups, then "Vis ældre".
- **Desktop.** Same groups. Inside a group the dinners lay out as today's grid, wrapping after 7. Empty dates are narrow placeholder tiles.
- **Empty state.** "Ingen middage planlagt." with "Lav en plan".

### 5.2 Create flow ("Ny plan" sheet)
- **Date strip.** Days shown as weekday letter plus date. It starts the day after the last planned dinner, or today if there are none, and is preselected with 7 days. Tapping a day toggles it, and the strip extends with arrows up to 4 weeks. A date that already has a dinner shows its dish name in small text. Selecting it asks: "Fre 18. har allerede Lasagne. Erstat den?" with "Erstat" and "Behold".
- **Indkøb line:** "Indkøb tir 15." (the day before the first dinner, not before today). Tapping it opens a small date picker. If an open shop falls 2 days or less before the first dinner, the default is to join it ("Med i indkøbet lør 12.").
- **Below:** today's wishes collapsed into the SettingsLine summary. The "Dage" stepper goes away.
- **"Lav planen"** fills the dates. If a second shop is suggested, it appears in the group after generation, not as a question in the sheet.
- **Save.** RPC `save_plan_dinners(p_plan uuid, p_settings jsonb, p_slots jsonb, p_replace date[])`, so replacing another plan's dinner, upserting and deleting happen in one transaction. A conflict on a date not listed in `p_replace` raises a typed error, and the client shows the replace question.

### 5.3 Adjusting
- **Dinner card or recipe sheet:** Behold, Nyt forslag, Find selv (as today), plus "Flyt til en anden dag" (single-select date strip; a taken date swaps) and "Fjern middagen".
- **Empty date row:** "Tilføj" adds a dinner to the plan whose dates are nearest and fills it with the planner.
- **Extend:** "Flere dage" under a plan's last dinner adds the next free dates to the same plan.
- **Shop ⋯ menu:** "Skift dato" (warns if a dinner moves to the previous group), "Slå sammen med forrige", "Del indkøbet". Handlet shops only offer "Ikke handlet endnu".
- **Edits to ready or handlet shops are allowed without "Ret i planen".** Reconcile updates unchecked rows only. For a handlet shop, the new dish's items land on the next open shop, or reopen the handlet shop as "Mangler 3 varer" when the dinner comes before the next shop.

### 5.4 Shopping list integration: one Indkøb list with a shop filter
Keep the single default list. Each plan row carries `shop_id`. The list shows:
- **"Næste indkøb"** (default): rows of the earliest open shop, plus manual rows (`shop_id is null` means "next trip"). The header reads "Til lør 5. dec".
- **A chip row above the list**, only when 2 or more shops are open. Tapping a later chip shows its rows read-only, with their pending state.
- **Checking the last open row of a shop** sets `shopped_at`, shows a toast "Indkøbet er handlet." with undo, and makes the next shop the default view.

Why not one list per shop: it would spawn and delete lists every week, break the learned store order and the Lister overview, and duplicate manual items like milk.

Plumbing:
- **Feed every open shop.** `usePlanFeed` becomes `useShopFeed` and runs over all open shops, not the viewed week (`App.tsx:99`).
- **Reconcile keyed by `(shop_id, key)`.** It keeps the "cleared means never re-add" rule.
- **Grocery data.** `useGrocery` loads `dinner_lines(today - 1, last dinner)` once and splits per shop with `assignShops`.

### 5.5 Ratings, Notifications, week numbers
- **Review prompts move from per week to per indkøb group.** Due when the group's last dinner is past and its plan was ready. Text: "Hvordan var middagene 6.-12. dec?". Dismiss key per shop id.
- **"Bedøm retterne"** sits on each past group.
- **`hadInPlan(recipeId, beforeWeek)`** becomes `hadBefore(recipeId, today)` on `plan_slots.date < today`.
- **Delete:** "Slet planen" moves to the plan's ⋯ ("Slet planen, 7 middage").
- **Week numbers** disappear from headings. The date strip shows a quiet "uge 51" at each Monday.

## 6. Push reminders on top

Household time zone Europe/Copenhagen; new `households.dinner_time time default '17:30'`.

| Reminder | When | Text (example) | Source |
|---|---|---|---|
| Thaw | 20:00 the evening before | "I morgen: tø laksen op." | frozen rows with a thaw recipe on that date |
| Pre-prep | dinner time minus `pre_prep_minutes`; 720 or more: 20:00 the evening before; 1440·n: 20:00 n days before; under 720: same day, rounded to the half hour | "I morgen: læg kikærter i blød." | `recipes.pre_prep_minutes` and `pre_prep_note` |
| Freeze overflow | 20:00 the evening before a "frys til lør" dinner | "I morgen: tag kødet ud af fryseren." | 3.3 overflow notes |
| Shopping day | 09:00 on the shop date, only "På listen" shops | "I dag: indkøb til 5 middage, 18 varer." | shops plus list rows |
| Suggested shop | 09:00 on the suggested date, only if accepted | as above | shops |
| Someone added to a list | immediately | "Mette satte mælk på Indkøb." | list_items insert (Lister plan) |

Infrastructure still missing:
- **Push subscriptions table:** `push_subscriptions(user_id, household_id, endpoint, p256dh, auth, created_at)` with RLS on the owner. VAPID keys in Supabase secrets.
- **Service worker.** The PWA uses vite-plugin-pwa's default generated worker (`vite.config.ts:36-56`). Push needs `strategies: 'injectManifest'` with a custom worker handling `push` and `notificationclick`.
- **Sender:** a `due_reminders(p_from, p_to)` SQL function computing reminders from dates; an edge function `send-reminders` run by `pg_cron` every 15 minutes; a `sent_reminders(kind, ref, date)` dedupe table, so moving a dinner reschedules naturally.
- **Settings:** per-user on/off for each kind, plus dinner time per household.
- **iPhone:** web push works only when the app is installed on the home screen. Show "Føj til hjemmeskærm for at få påmindelser" when not standalone.
- **Permission prompt** only after a user action ("Slå påmindelser til"), never on load.

## 7. Phased delivery

Riskiest assumptions first: (a) shelf-life suggestions would be noisy, (b) the migration loses or shifts data, (c) the main-tab grouping confuses people.

**Phase 0: Check the shop suggestion on real plans (no user change).** `src/shops.ts` with `assignShops` and `suggestShops`, unit tests, placeholder shelf-life fixtures, and a read-only script over every existing locked plan reporting how many 7-day plans would get a second shop and which items drive it. Acceptance: fewer than about 40% of 7-day plans get a suggestion, and every driving item is plausibly perishable.

**Phase 1: Dates under the hood.** Migration 2.2 and 2.4 minus the shop UI. The client reads and writes dates; the UI still shows weeks and "Dag n". Acceptance: every existing plan renders identically; a second dinner on a used date fails in SQL; the shopping list is unchanged; tests pass; row counts match.

**Phase 2: Dated plans, grouped by shop.** Main tab per 5.1, create flow per 5.2 (one shop per plan, no shelf life yet), list chips per 5.4, `useShopFeed`, planner context and neighbours, `plan_candidates` by date, reviews per group, WeekNav removed, `#plan` route, chat on dates. Acceptance: the Wednesday-to-Sunday-week-after example with Thursday and Tuesday off shows 10 dinners in one group; a new plan defaults to the day after the last dinner; a taken date asks to replace; the list shows only the next shop's rows plus manual rows; checking the last row sets "Handlet"; past groups collapse.

**Phase 3: Adjusting.** Move, add and remove a dinner; "Flere dage"; shop "Skift dato", "Slå sammen", "Del indkøbet"; edits to ready and handlet shops. Acceptance: at most one dinner per date, rows move to the right shop, checked rows are never touched.

**Phase 4: Shelf life and second shop.** The researched tables, `shelf_life()`, `dinner_lines` with keep columns, earliest-valid assignment, suggestion UI, `one_trip`, ripeness texts, storage hints, freeze-overflow notes. Acceptance: fish on day 8 of a 10-dinner plan suggests "Handl igen" the day before; "Én gang er nok" removes it and adds "frys til ..."; frozen-fish households get no fish-driven suggestion; avocado for day 5 reads "Avocado, hård".

**Phase 5: Push.** Infrastructure per section 6, then thaw and pre-prep, then shopping day, then list changes. Acceptance: a reminder arrives once at the right local time; moving the dinner moves it; turning a kind off stops it; it works on an installed iPhone app.

**Phase 6: Cleanup.** Drop `plans.week`, `plan_slots.day`, `list_items.plan_day`, and `plans.status` if Q6 says so. Delete the week helpers and `src/WeekNav.tsx`.

## 8. Open questions (each with a recommended answer)

1. **Tab name?** Recommend "Plan".
2. **Ingredient on the earliest or latest shop that keeps it?** Recommend earliest.
3. **Mark a shop "Handlet" automatically when its last row is checked?** Recommend yes, with undo and "Ikke handlet endnu".
4. **Default shop date for a new plan?** Recommend the day before the first dinner, not before today; join an open shop 2 days or less before the first dinner.
5. **Dinner time for reminders?** Recommend one household setting, default 17:30.
6. **Keep "Planen er klar"?** Recommend keeping it in phases 2-3; revisit after phase 3.
7. **Where do manual items go?** Recommend `shop_id null`, shown with the next shop.
8. **Ripening fruit:** buy hard and mark it on the list rather than forcing a second shop. Recommend yes.
9. **Neighbour rule over skipped days?** Recommend a gap of 2 days or less counts.
10. **Can past dinners be edited?** Recommend rating and removing only.
11. **Show week numbers anywhere?** Recommend only as a quiet "uge 51" in the date strip.
12. **Maximum plan length?** Recommend a 28-day strip and no hard cap on dinners.
13. **Freezer fallback for meat and fish with "Én gang er nok"?** Recommend yes, meat and fish only.
14. **Learn the shopping weekday?** Recommend not now.

## 9. What we would not do
- A month or calendar grid view; the grouped list is the calendar.
- Lunches or more than one dinner per date.
- A list per shop, or per-store routing of items.
- Fridge inventory or leftover tracking.
- Per-household shelf-life overrides or learning from what spoiled.
- Learning the shopping weekday, or reading the device calendar.
- Server-side planning; the planner stays in the client.
- Keeping week-based compatibility code (UAT allows the break).
- Time zones other than Europe/Copenhagen.
- Push before phase 2 is stable; reminders on wrong dates are worse than none.
- A stored dinner-to-shop link; grouping stays derived from dates.
- Prices or "cheapest day to shop".
