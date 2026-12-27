# Madkabalen feature inventory

Every user-facing feature as of `main` at 83085fe (0.15.0 plus `## Næste version`). Sources: `src/*.tsx`, `supabase/functions/chat` and `send-reminders`, CHANGELOG.md, AGENTS.md and the live schema. On-screen names are quoted as the app shows them.

Columns:

- **Reach**: the clicks from the app root. Tab names are the bottom bar (phone) or the left bar (desktop). "Plan card" is a dinner card in an open madplan.
- **Works when**: what a spec should assert.
- **Data**: the tables, RPCs and views behind it.
- **Risks**: known or likely data-mapping problems. B-numbers refer to the probes in `probes/BASELINE.md`.
- **e2e**: **yes**, **partly** (what is left out) or **no** (why).

Test household facts the specs can rely on after each wipe: name `E2E`, 2 adults, no children, no diet, allergies or excluded ingredients, dinner at 18:00, `Køb fisk på frost` off, Sous on, no plans, no lists (the default `Indkøb` list is created on first load by `ensure_default_list`), no reviews.

Totals: 150 features in 14 areas. 123 are fully testable, 19 partly, 8 not at all.

| Area | Features | yes | partly | no |
| --- | ---: | ---: | ---: | ---: |
| A Sign-in, household, invites | 14 | 7 | 3 | 4 |
| B Plan generation and settings | 16 | 16 | 0 | 0 |
| C Plan editing, drag, locking | 18 | 17 | 1 | 0 |
| D Har allerede review | 7 | 7 | 0 | 0 |
| E Shopping lists and live sync | 20 | 18 | 2 | 0 |
| F Recipes, explore, shelves, filters, search | 12 | 12 | 0 | 0 |
| G Recipe sheet | 12 | 8 | 3 | 1 |
| H Rating dinners | 5 | 5 | 0 | 0 |
| I Sous chat | 14 | 12 | 2 | 0 |
| J Reminders, notifications, push | 7 | 3 | 2 | 2 |
| K News and changelog | 4 | 4 | 0 | 0 |
| L Settings | 11 | 11 | 0 | 0 |
| M PWA, offline, sync, navigation | 8 | 3 | 4 | 1 |
| N Cross-cutting look and feel | 2 | 0 | 2 | 0 |
| **Total** | **150** | **123** | **19** | **8** |

## A. Sign-in, household, invites

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Login screen | Root, signed out | Logo, "Madkabalen", "Fortsæt med Google". No other sign-in on live. | `auth` | | partly: renders signed out (clear storage); Google itself cannot be scripted |
| A2 | Google sign-in | "Fortsæt med Google" | Returns signed in; an unlisted email sees "Din konto mangler adgang. Spørg den, der inviterede dig." | `auth`, `signup_allowlist` | | no: Google OAuth |
| A3 | Session restore | Root with a stored session | Opens the app without the login screen | `auth` | Session tokens expire after 1 hour; a long run needs a fresh global setup | yes (global setup) |
| A4 | Onboarding: Ny familie | Signed in without a household: "Ny familie", type name, "Opret" | Household created, app opens on Madplan | `create_household` | | partly: needs e2e-2 to leave first (A13), then the wipe moves it back |
| A5 | Onboarding: join with code | Without a household: "Har du en kode?", type code, "Kom med" | Joins; wrong or expired code shows "Koden virker ikke. Bed om en ny." | `join_household` | Codes are case-insensitive and trimmed | yes, with A13 and A11 (e2e-1 reads the code) |
| A6 | Invite link `#join=CODE` | Opening a shared link | Code waits in sessionStorage, Onboarding shows "Du er inviteret" first | `madplan-join` | | no: needs a deep link, which the suite does not use |
| A7 | Already a member | Invite link while in a household | "Du er allerede med i E2E..." with "Fortsæt" | | | no: deep link |
| A8 | Familienavn | Indstillinger, Familie, "Familienavn", edit, "Gem" | "Navn gemt."; "Gem" only shows when changed; max 60 chars | `households.name` | | yes |
| A9 | Hvem spiser med | Indstillinger, "Voksne" stepper, "+ Tilføj barn", age select, "×" | Portions update (child portion by age); shopping amounts follow | `households.adults, child_ages, servings` (generated) | Serving variants in recipes (G3) and grocery amounts depend on `servings` | yes |
| A10 | Medlemmer | Indstillinger, Familie | Both members listed, "dig" on self; display name from `full_name` | `household_people` | | yes |
| A11 | Invitationskode | Indstillinger, Familie | Code and "Gælder til <date>"; "Udløbet. Lav en ny." when expired | `households.invite_code, invite_expires_at` | | yes |
| A12 | Del link, Ny kode | "Del link", "Ny kode" | Share sheet or clipboard; "Den gamle kode er erstattet." and old code refused | `new_invite_code` | | partly: share sheet cannot be checked; clipboard can with permission |
| A13 | Fjern member, Forlad familien | Creator: "Fjern" by a member; anyone: "Forlad familien"; the last member sees "Slet familien?" and types the family name | Removing rotates the code; leaving as last member deletes the family | `remove_member`, `leave_household`, triggers `household_after_member_left`, `private_lists_follow_member` | Private lists follow the member; plan items on them lose their plan link | yes, as e2e-2 only, never "last member" (would delete the household; wipe recreates it but its id must match) |
| A14 | Log ud | Indstillinger, Appen, "Log ud" | Signs out; with unsent list changes asks "Log ud?" with "Ikke-gemte ændringer går tabt."; local data cleared | `forgetLists` keys | A new localStorage key not added to `forgetLists` survives sign-out | no in the main run: it revokes the stored session; run last or in its own context with a fresh sign-in |

## B. Plan generation and settings

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Empty state | Madplan with no plans | "Ingen middage planlagt." with the logo and three short steps, and "Ny madplan" in the card; grey placeholder bars only while loading | `plan_slots` | | yes |
| B2 | Ny madplan: pick evenings | "Ny madplan" or "Ny madplan fra <dato>" | Calendar strip, next free evening preselected, more days on demand, summary "N middage, <range>" | `plans`, `plan_slots` | A skipped evening inside another plan cannot be picked | yes |
| B3 | Replace a planned evening | In the strip, a day that has a dinner | "Erstat?" with "Behold" and "Erstat"; summary says how many are replaced | `save_plan_dinners p_replace` | MP409, MP422, MP423 refusals | yes |
| B4 | Konfigurér madplan (new) | Ny madplan, "Konfigurér madplan" | Højst tid (30, 45, 60 min, Ingen grænse), Minimum day counters incl. Favoritdage, Skal med i ugen (max 6) | `plan_candidates`, `ingredient_search` | Diet counters hidden when the family diet already covers them | yes |
| B5 | Lav madplan | "Lav madplan" | Plan opens with a dish per evening that respects time, diet, allergies, excluded ingredients, hidden dishes and source weights | `plan_candidates`, `recipe_cards`, `src/planner.ts` | Time limit counts total time (B01); quick dishes needing prep (B02); 11b diet groups miss meat, so a diet family can get Stifado; mains typed wrong (B04) | yes; data review checks every dish against the household settings |
| B6 | Settings remembered | Next Ny madplan | Last plan's time, sides and diet counts preset, includes cleared | `plans.settings` | | yes |
| B7 | Konfigurér madplan (draft) | Draft plan, "Konfigurér madplan" | "Opdatér" swaps only dishes that break the new rules, flashes them and shows "N retter byttet." with "Fortryd"; on phones the summary line also shows time limits and allergies ("Højst 30 min man.-tir. · uden nødder") | `plans.settings` | | yes |
| B8 | Included ingredient missing | Include something rare | A rust warning icon after "med X" in the Konfigurér summary and on the X chip ("X passer ikke"); too few favourites read "2 af 3 favoritdage" with the same icon | `plan_candidates p_require` | | yes |
| B9 | Diet days on cards | Plan with Vegetardage etc. | "Vegetardag", "Fiskedag", "Vegansk dag" labels; a note when the dish does not match | `recipe_facts.is_vegetarian, is_vegan, is_pescetarian` | B11: facts contradict ingredients (600 dishes with unresolved meat) | yes |
| B10 | Sæsonlinje | Draft plan, below the days | "I sæson i planen: ..." when the plan has season ingredients, then Se alt i sæson (Se sæsonens råvarer when none), which opens the month's season list in place | `season_hits`, `in_season_now` | | yes |
| B11 | Nye forslag | Draft, "Nye forslag" | Every dish still ahead replaced; past evenings stay | planner | | yes |
| B12 | Gem madplanen | Draft, "Gem" | Toast "Madplanen er gemt." with "N varer klar til listen." once the list is fed, and "Gennemgå", which opens the review on Indkøb; "Redigér madplanen" replaces the draft buttons; groceries go to Indkøb as pending; other member gets a plan push (J3) | `save_plan_dinners`, `list_items.pending`, `grocery_items` | Both members' open apps feed the list (`PlanFeeds`): check for duplicate lines with two contexts open | yes |
| B13 | Redigér madplanen | Ready plan, "Redigér madplanen" | Back to Forslag; its untouched list items are taken back; leaving a changed edit asks "Gem ændringer?" with "Kassér ændringer" (rust link) and "Gem", and tapping outside stays | `list_items` | Items already marked bought or had should stay | yes |
| B14 | Slet madplanen | Saved plan being edited, bottom, "Slet madplanen", confirm | Plan and its groceries leave the plans and lists; toast "Madplanen er slettet." with "Fortryd"; "Slettede madplaner" in the overview restores it with "Gendan" for 30 days, groceries and ticks included; ratings kept | `trash_plan`, `restore_plan`, `trashed_plans`, `plans.deleted_at` | Restore while another plan holds one of its dates says "En af dagene er optaget." | yes |
| B14b | Kassér forslaget | Draft never saved (`plans.saved_once` false), bottom, "Kassér forslaget", confirm "Kassér forslaget?" | Plan leaves for good: no entry under "Slettede madplaner"; toast "Forslaget er kasseret." without Fortryd | `discard_draft`, `plans.saved_once` | Refused for once-saved, trashed and other households' plans and drafts with list items; a saved plan being edited shows Slet madplanen on every device | yes |
| B15 | Madplaner overview | Two or more plans, or a past plan: "Alle madplaner" | Cards with range, Klar or Forslag, notes (missing items, waiting ratings), dinner strip with "I aften"; whole card opens the plan | `overviewRows` | | yes |
| B16 | Tidligere madplaner | Overview, "Tidligere madplaner" | Folded by default; "Vis flere", then "Vis ældre"; past plans open and can be rated | `pastPlans` | | yes: make a plan, then move the browser clock past it with `page.clock` |
| B18 | Saving a new plan | Ny madplan › Lav madplan | The proposal shows from the save: no reload of every plan, cards only for the picked sides, no reads beside the save; a failed save leaves no plan and names the error; a failed card fetch still shows the saved plan | `persist`, `withSideCards` | | yes: fail `save_plan_dinners` or `recipe_cards` with `page.route` |

## C. Plan editing, drag, locking

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | No Behold | Day menu, recipe sheet, plan card | Removed: no Behold button, no "Beholdt" tag, Byt always enabled in a draft; "Nye forslag" re-rolls every evening still ahead; pins saved before are ignored in drafts and cleared on the next save | `plan_slots.locked` (drafts read it as false) | | yes |
| C2 | Nyt forslag for a day | Plan card, shuffle "Byt <dato>" | New dish, old one gone, flash on the card | planner | | yes |
| C3 | Søg | Plan card, search icon, or recipe sheet "Mere", "Søg" | Opskrifter opens as "Ret til <dato>"; open a recipe, "Brug til <dato>" sets it. From the sheet's Tilbehør tab it opens as "Tilbehør til <dato>" and sets the side | `browse_recipes` | Picker defaults to Aftensmad, or Tilbehør from the side tab | yes |
| C4 | Day menu | Plan card, "Mere for <dato>" | Pop-up with "Flyt", "Skub en dag", "Fjern middagen" | | | yes |
| C5 | Flyt | Day menu, "Flyt" | Strip of days; picking a free day moves, a planned day swaps ("Byt") | `adjust.ts` | Moving into another plan or a ready plan refused | yes |
| C6 | Skub en dag | Day menu, "Skub en dag", its sub-line the range that moves ("tir-tor → ons-fre") | That dinner and the rest of the plan move one evening on; an evening whose dish is now longer than its "Maks tid" shows the note "Længere end aftenens N min."; the card's own "Byt" (C2) replaces it, nothing is swapped by itself | `adjust.ts`, `overLimit`, `plans.settings.limits` | Diet days follow the dishes, so no move breaks one | yes, inflating one dish's minutes with `page.route` |
| C7 | Fjern middagen | Day menu, recipe sheet "Mere", or empty card | Day becomes "Ingen middag" | `plan_slots` | | yes |
| C8 | Drag to another day | Grip on a card (mouse or touch) | Others shift; screen reader text; refused drops say why; over-limit evenings flagged as in C6 (also after Flyt and a closed gap) | `useDinnerDrag`, `reorderMoves` | | yes (mouse on desktop, touch on phone) |
| C9 | Tilbehør | "+ Tilbehør", "×" (Fjern tilbehør), recipe sheet "Nyt tilbehør", "Ny ret" and the side tab's "Mere", "Fjern tilbehør" | Side added, removed or swapped; a removed side stays off until the evening gets a new main; "Ny ret" picks the side again by the pairing rules, or none when the new main needs none; vegetarian main gets a vegetarian side | `plan_candidates meal_type=side` | Side diet must follow the main (fixed in 0.15) | yes |
| C10 | Tilføj dag | Draft or editing: "Tilføj <dag>" above the first day for the evening before, below the last day for the evening after | Adds the evening before or after; disabled with reason when it is past or in another plan | `freeDayBefore` | | yes |
| C11 | Gap | "Intet planlagt" day: "Tilføj" or "Fjern" | Adds a dinner there, or closes the gap so later dinners move up | `closeGap` | | yes |
| C12 | No dish fits | Strict settings | "Ingen ret passer. Løsn kravene." with "Fjern middagen" | | | yes |
| C13 | Recipe sheet from a plan | Tap the dish name or "Tilbehør ..." | Tabs "Ret" and "Tilbehør"; draft adds Ny ret and a "Mere" menu with Søg, Spørg Sous, Flyt, Skub en dag and Fjern middagen; the Tilbehør tab has Nyt tilbehør and a "Mere" menu with Søg, Spørg Sous and Fjern tilbehør (Escape closes it, focus back on "Mere"); "Tilbehør: <navn>" link at the end | `recipeDetail` | | yes |
| C14 | Refusals | Moves into taken or ready days | Toast: "En af dagene er optaget." and the like | MP409, MP422, MP423 | | yes |
| C15 | Tonight and past days | Today's card | "I aften", stronger frame; greyed two hours after "Vi spiser kl."; past days dimmed and read-only | `households.dinner_time` | Copenhagen time; the suite sets `timezoneId` | yes, using a dinner time set in Indstillinger |
| C16 | Hourglass and thaw marks | Card with a pre-prep or frozen dish | Hourglass by the dish, text in the tooltip | `recipes.pre_prep_minutes`, `recipes.post_prep_minutes`, `plans.freezer` | B12: 78 dishes ask for more than 3 days | yes |
| C17 | Retired dish | A plan dish later hidden | Note with "Ny ret"/"Nyt tilbehør"; banner "N retter ..." with "Nyt forslag" | `recipes.hidden, hidden_reason` | | partly: needs a recipe hidden after planning, which the suite must not do to live recipes; mock with `page.route` |
| C18 | Live plan sync | e2e-2 has the plan open, e2e-1 edits | e2e-2 sees the change without reloading | `user:<uid>:plans` broadcast | | yes (two contexts) |
| C19 | Skub en dag on a missed dinner | Recipe sheet "Mere" of a past day (not its row in Tidligere dage), for a dinner of the last 7 days with no dish rated since its date, in an open plan | Lands today (tomorrow once tonight is eaten); the dinner there and every later one go to the next dinner day, on into following draft plans; past dinners in between stay; hint "tir-tor → i dag-fre"; toast "Tir → i dag." with Fortryd restoring every plan | `pushMissed`, `missedHint`, `isMissed`, `recipe_ratings.updated_at` | A ready plan: "Redigér madplanen først."; a ready plan further on: "<dag> er i en låst madplan."; saves go latest plan first, Fortryd earliest first | yes (visual `pushMissed.spec.ts`, mocked) |

## D. Har allerede review

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | New items notice | After B12: Lister overview or Indkøb | Banner "N varer fra madplanen" and "Tjek hvad I har"; while it shows, the Indkøb card leaves out "N nye fra madplanen" | `list_items.pending` | | yes |
| D2 | Stages | "Se dem" | Steps "Fra fryseren", "Friske varer", "Holdbare varer" (only those with items), progress "x af y har I" | `haveStages.ts`, `ingredients.category` | An ingredient in the wrong category lands in the wrong step | yes |
| D3 | Mark had | Tick an item's checkbox, "Har alt", "Ryd" | Ticked checkbox, large running count "N på listen" that drops as items are ticked | `list_items.have_at` | | yes |
| D4 | Staples pre-ticked | First visit to a stage | Salt, peber, olie, smør, mel, sukker already ticked | `staples.ts` | | yes |
| D5 | Fra fryseren | Freezer step, tick meat or fish | The row swaps its day for a snowflake and "tø op <dag>.", also in the plan's Fra fryseren sheet; plan's "Fra fryseren" line lists it; "Natten over" in the recipe; thaw reminder | `plans.freezer` | Rekeyed ingredients (AGENTS.md) drop the mark | yes |
| D6 | Finish | Last step, "Tilføj N til listen" or "Færdig" | "Listen er klar" with two count tiles ("N på listen", "N I havde") and "Tø ... op aftenen før" | | | yes |
| D7 | Back | "Tilbage" | Previous step, or out of the review on the first | | | yes |

## E. Shopping lists and live sync

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Lists overview | Lister, "Alle lister" | Cards with type icon, lock for private, notes (what is missing), item preview, "+N" | `shopping_lists`, `list_items` | | yes |
| E2 | Single list opens directly | Lister with one list | Opens Indkøb, no overview | `listView` | | yes |
| E3 | Ny liste | Overview, "Ny liste" | Navn, "Hvem kan se listen" ("Kun mig" or "Familien", no hint), Type (10 kinds), "Gruppér efter"; opens the new list | `shopping_lists` | | yes |
| E4 | Ret listen | Overview "Ret <navn>" (…) or list menu | Rename, type, grouping, privacy (creator only; others and Indkøb see the value with a lock icon), "Slet listen" | | Indkøb keeps its type | yes |
| E5 | Add on phone | Open list, "Tilføj" | Full-screen add, "2 l mælk" parsed, stays open, "Ofte købt" and "Relaterede" suggestions, tap again removes, "Færdig" | `ingredient_catalog`, `addSearch.ts` | Suggestions from lists of the same type only | yes (phone) |
| E5b | Tapped suggestion stays put | Open list, "Tilføj", type "Toma", tap row 2 | Field clears, rows (typed row included) stay until the next keystroke, tapped row shows ✓ "Tilføjet" then ×, "Færdig · 1"; × takes it off in place | `addSearch.ts` | | yes (phone) |
| E6 | Add on desktop | Open list, field at the top; type anywhere or "/" | "Enter tilføjer, Esc lukker" | | | yes (desktop) |
| E7 | Check off | Tap a row's checkmark (44px target; the rest of the row opens the row menu) | After a moment the row moves to "Købt (n)"; toast "X købt." with "Fortryd" | `list_items.checked_at, checked_by` | | yes |
| E8 | Ryd købte | "Købt (n)", "Ryd købte" | "N varer ryddet." with "Fortryd"; singular "1 vare ryddet" | `cleared_at` | | yes |
| E9 | Row menu | Tap a row (or long press, right click) | Typed items (not madplan or merged lines) get Luk and "Gem" at the top, a large Navn field, "Mængde" with −/+ and "Enhed", and a Note field; Gem or Enter saves, Luk, Escape or the scrim discard; empty Mængde clears the amount; toast "Omdøbt til X." or "X rettet." with Fortryd; the note shows under the row; madplan lines show name, amount and recipe line read-only; the item re-sorts by the new name unless its category was chosen by hand. "Varegruppe" (move to another zone, remembered; a merged zone stores its main category, e.g. Køl as mejeri), "Del op", "Fjern fra listen" | `household_item_categories`, `user_item_categories`, trigger `list_item_defaults` | | yes |
| E10 | Kinds of one item | Rows like several tomato kinds | Grouped; "Saml" merges with "Køber <x>." and undo; ✕ keeps them apart as plain rows with undo; "Del op" splits | `list_items.family, merged_into_key, kept_apart` | | yes |
| E11 | Grouping | Ret listen, "Gruppér efter" | Varegruppe zones in the household order (Frugt og grønt, Brød, Kolonial, Kød og fisk, Køl, Frost, Drikkevarer, Husholdning og pleje, Andet last), sorted by shelf inside a zone (Køl: mejeri, æg, ost, pålæg), then name; Byggemarked only on non-grocery lists, Opskrift (by dish in day order), Ingen gruppering | `STORE_GROUPS`, `zoneOrder`, `ingredients.category` | Wrong ingredient category means wrong aisle | yes |
| E12 | Plan items | Indkøb after D6 | Lines name days and dishes ("tor 10"), plural forms, optional "evt.", fish as fillets with weight, own items merged with plan items | `grocery_items`, `grocery.ts` | B05 (few ingredients) and B06 (cut lines) give wrong or missing lines; unit merging | yes; data review compares lines with recipe ingredients |
| E13 | Who added and bought | Row sub-text | Names of the member who added and who bought | `added_by`, `checked_by` | | yes (two users) |
| E14 | Live list sync | e2e-1 and e2e-2 on one shared list | Adds, checks, deletes appear for the other within seconds; a line the other member adds arrives with their first name as a badge, which folds to the initial after about 2 s | `user:<uid>:lists` broadcast | `broadcast_list_change` must repeat the private-list rule | yes (two contexts) |
| E15 | Private lists | Ny liste, "Kun mig" (or "Familien") | Lock icon; the other member never sees it, not even live | RLS, broadcast | | yes (two contexts) |
| E16 | Deleted list | e2e-2 deletes the list e2e-1 has open | e2e-1 sees "Listen findes ikke længere." | | | yes (two contexts) |
| E17 | Offline and status | Go offline (`context.setOffline`) and edit | Header says "Offline, N ændringer venter"; back online it sends and the line goes away; tap to retry | `listSync.ts`, `syncStatus.ts` | | yes |
| E18 | Pull to refresh | Phone, pull the list down | "Opdateret" or "Kunne ikke opdatere" | `usePull` | | partly: touch drag gestures are synthetic in Playwright |
| E19 | Fresh after reconnect | Background, reconnect | Missed changes fetched | realtime | | partly: hard to force a socket drop; use offline then online |
| E20 | Rækkefølge i butikken | Indstillinger, Lister: drag handle or "Flyt <zone> op/ned", "Nulstil" | Sections on every list and the Opskrift cards follow the household order; Andet stays last ("Altid sidst") and cannot move | `households.store_order` (zone id to rank) | Unknown or missing zone ids fall back to the default order | yes |
| E21 | Butikskæde | Indstillinger, Lister, the first row "Kæde" of Rækkefølge i butikken; setup step "Hvor handler I?" after Middagstid | Picking a chain from the dropdown ("Kæde" in Indstillinger, "Butikskæde" in setup) sets the store order to its template; "Ved ikke" (setup) or "Ingen" (Indstillinger) stores none and the standard order; replacing an order the family rearranged asks first; Nulstil goes back to the chain's order; the Lister summary says "Netto" or "Netto, tilpasset" | `store_chains`, `households.store_chain` | Indstillinger shows the no-chain choice as "Ingen", setup as "Ved ikke" | yes |

## F. Recipes, explore, shelves, filters, search

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Search | Opskrifter, "Søg opskrifter" | Results follow the text after a short pause, old results stay while searching, count "N opskrifter" or "Ingen opskrifter passer." | `browse_recipes` | | yes |
| F2 | Vis flere | Bottom of results | "Vis flere (N tilbage)" appends full rows | `browse_recipes p_offset` | | yes |
| F3 | Hurtigt i aften | Opskrifter, no search or filters | Up to 12 dishes, each at most 30 min total and no pre-prep | `plan_candidates` (100 rows), `prePrep`, `shelfPicks.ts` | **On `main` it picks from 100 random candidates in the browser, so it shows about 5 (B03).** Fix on branch `quick-shelf`. B02 dishes that need prep anyway | yes; assert 12 cards and check each card's time |
| F4 | I sæson | Same | Dishes whose main produce is in season; Sæsonvarer opens the month's season list (one kind per tab on a phone, columns on a wide screen, ‹ › for other months) | `season_hits`, `heroes`, `in_season_now`, `in_season` | | yes |
| F5 | Jeres favoritter | Same, after at least 3 mains rated 4 or more | Those dishes, not hidden or blocked by diet | `household_recipe_ratings`, `avoid_hits` | | yes (needs ratings first, H1) |
| F6 | Filtre | "Filtre" | Sheet with Kategori, Skal indeholde (max 6, all required), Slags ret (main only), Kilde, Tid, Kost, Sortér; button shows the live count "Vis N opskrifter"; nothing applies until it is pressed | `browse_recipes`, `recipe_sources` | | yes |
| F7 | Active filters | Under the search box | A chip per filter with "Fjern <x>", "Nulstil"; badge count on "Filtre" | | | yes |
| F8 | Skjul fravalgt kost | Family with a diet | Chip on by default; off shows dishes the diet excludes; notice about allergies | `browse_recipes p_household`, `recipe_browse.food_groups, allergens` | **B11b: 354 dishes slip through diet rules** | yes; data review checks visible dishes against the diet |
| F9 | Sort | Filtre, "Sortér" | Forslag, Navn, Hurtigst (by total time), Din bedømmelse | `browse_recipes p_sort` | Total time with passive minutes (B01) | yes |
| F10 | Recipe cards | Anywhere a list of recipes shows | Name without "(4 pers.)", type, protein dot and name, total time or "Tid ukendt", hourglass, site, own stars | `recipe_cards`, `browse_recipes` | B08 names with glued subtitles and trailing marks; B04 types | yes; data review reads the cards |
| F11 | Ingredient search | Filtre, Konfigurér madplan, Indstillinger | Suggestions appear when typing, names starting with the text first, "(alle slags)" umbrellas where allowed, max reached | `ingredient_search`, `ingredient_catalog` | | yes |
| F12 | Source weights in results | Indstillinger, Opskriftskilder "Aldrig" | That site's dishes never suggested; still findable in Opskrifter | `households.source_weights` | | yes |

## G. Recipe sheet

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | Photo | Open a recipe | Image loads; small images shown sharp on a blurred fill; tall images beside the text on desktop | `recipes.image_url` | Broken image URLs are hidden | partly: third-party images may be slow or gone |
| G2 | Meta line | Same | "N min arbejdstid, M min i alt", hourglass ahead time, "Til N personer", site link (plain text when `source_dead`), "... i sæson" | `recipes` | B01 impossible times; B10 dead links | yes |
| G3 | Ingredients | Same | Grouped with headings, amounts in their own column, the serving variant that fits the family, spelling fixed | `recipes.ingredients`, `grocery.ts` | B05, B06; group headings ending in ":" | yes; data review reads them |
| G4 | Method | Same | Numbered steps; pre-prep box first; "Natten over" thaw box when chosen | `instructions`, `pre_prep_note`, `post_prep_note` | B12 notes without minutes | yes |
| G5 | Hold skærmen tændt | Same, switch | Switch stays on for the session | Wake Lock API | | partly: headless Chromium may refuse the lock; only the switch state is checked |
| G6 | Spørg Sous | Same, "Spørg Sous" | Chat opens with the recipe as context | | | yes |
| G7 | Reviews board | Same, "Anmeldelser" | Average, everyone's stars and text newest first, "Vis flere" | `recipe_ratings_for` | Reviews are global: test reviews show to real families until the wipe | yes; review a rarely seen recipe and keep the text short |
| G8 | Write a review | Recipe from a ready plan or a past dinner, "Bedøm opskrift" | Stars and text; saved only on "Send", then locked; an unsent draft is remembered | `post_review`, `reviewDraft.ts` | | yes |
| G9 | Edit and delete own review | Own review, "Rediger", "Slet" | "(redigeret)" after an hour; delete within an hour removes it, later leaves "Anmeldelse slettet" | `edit_review`, `delete_review` | | partly: the one-hour rules cannot be waited for |
| G10 | Skjul retten | Own rating of 2 or less | "Skjul retten", then "Skjult for familien." with "Vis igen" | `household_hidden_recipes` | | yes |
| G11 | Admin hides a review | Admin only | "Fjern anmeldelse?", "Anmeldelse fjernet" | `set_review_hidden`, `admins` | | no: the test users must never be admins (the wipe refuses) |
| G12 | Close | "×", Esc, back button | Sheet closes, page stays | `Sheet.tsx` | | yes |

## H. Rating dinners

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | Bedøm on a card | Past dinner, "Bedøm" | "Bedøm aftensmaden" sheet with stars for main and side, comment, "Send", "Spring over", "Se opskrift" | `post_review` | Needs past dinners: plan for today and set the browser clock past dinner time or later days | yes |
| H2 | Rated count | Plan with past dinners | "x af y bedømt"; Bedøm stays until both dishes are rated | `ratedCount` | | yes |
| H3 | Bell prompts | Bell, dinners of the last 7 days | Entries with weekday and date; opening one opens H1; stars save at once with "Gemt", another star changes it, "Fortryd" removes it, "Tilføj note" adds a note; the entry stays until the bell closes; a failed save shows "Kunne ikke gemme." with "Prøv igen" | `rating_prompt_seen`, `rating_prompt_skips` | | yes |
| H4 | Skip | "Spring over" or "Fjern" | Entry gone for this person only | `rating_prompt_skips` | | yes (two users) |
| H5 | Ratings in cards | After rating | Stars on the plan card and recipe cards | `recipe_cards.rating` | | yes |

## I. Sous chat

Every message calls the real model (`claude-haiku-5-5`) and counts toward the family's daily budget and the shared cap of $2 a day. The live budget is $0.05 per person per day (`llm_daily_budget_micro_usd = 50000`); provisioning raises the test household to $0.20.

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | Open and close | "Spørg Sous" on any tab | Panel titled "Sous" with the place (tab, list or recipe); "Hej, jeg er Sous, din souschef." and chips for the place; "Luk", back button and Escape close it; below 1024px a window rises from the Sous tab above the tab bar with a scrim (tapping it closes), the tab turns into an X labelled "Luk" and closes it again, another tab closes it without an extra back step; from 1024px a round button bottom-right that turns into a close button, no scrim | `chatContext.ts` | | yes |
| I2 | History | Reopen | The same conversation on every tab; only your own | `chat_messages` | | yes (two users see separate histories) |
| I3 | Ask about a recipe | Recipe sheet, "Spørg Sous", "Kan jeg erstatte fløde?" | Answer about that recipe | `recipe_details` tool | | yes |
| I4 | Swap a dinner | Draft plan, "Mere fisk" (a saved plan: see I14) | Card per change with date and old to new; "Fortryd" puts it back; "Ændret siden" when changed again | `replace_dish`, `search_recipes` | Never touches kept days unless named; diet rules (B11b) | yes |
| I5 | Show recipes | Opskrifter, "Noget med laks" | Recipe cards in the answer; tap opens the recipe | `find_recipes`, `show_recipes` | Never shows hidden dishes or turned-off sources | yes |
| I6 | List changes | Lister, "Tilføj til tacos" | Items added to the list with a card and "Fortryd" | `add_list_items`, `remove_list_items`, `check_list_items` | Writing to a shared list after reading a private one needs the list named | yes |
| I7 | Settings changes | Indstillinger, "Vi spiser kl. 18.30" | Setting changes, card with "Fortryd"; time only 16:00 to 22:00 | `update_settings` | Removing an allergy, diet rule or excluded ingredient only when the message names it | yes |
| I8 | Help | "Hvordan inviterer jeg?" | Answer from the built-in help | `HELP` | | yes |
| I9 | One answer at a time | Send twice quickly | Second waits or is refused | `begin_llm_request` -4 | | yes |
| I10 | Budget spent | Spend the budget | "Sous har fri resten af dagen." and the field says "Prøv igen i morgen" | `my_llm_budget` | | partly: reaching the cap costs money; mock the edge function response instead |
| I11 | Errors | Network failure | "Sous svarede ikke. Prøv igen."; partial answers keep their undo | `api.chat` | | partly: mock with `page.route` |
| I12 | Chat off | Indstillinger, "Chat med Sous" off | Button gone on every tab, for this person only | `person_prefs.chat_off` | | yes |
| I13 | Deleted plan in history | Delete a plan Sous changed | Old cards say "Madplan slettet" | `chat_messages.plan_id` | | yes |
| I14 | Swap in a saved plan | Saved (Klar) plan shown, or the current plan from another tab, "Byt fredag til noget med kylling under en halv time", typed or spoken | Nothing changes yet: a card with the old dish crossed out, the new dish, "Behold" and "Byt"; "Byt" swaps it the same way as "Søg" by hand, the plan stays saved and Indkøb follows; then "Fortryd"; "Behold" leaves the plan and says "Beholdt"; "Ændret siden" or "Ikke byttet" when the evening changed or passed | `replace_dish` with `proposed`, `proposalState` | Sous never writes a saved plan itself; drafts still change at once | yes (chat mocked with `page.route`) |

## J. Reminders, notifications, push

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| J1 | Bell | Top right | Count of new items; opens "Notifikationer" (sheet on phone, pop-up under the bell on desktop) with "Intet nyt." when empty | rating prompts, news | | yes |
| J2 | Notification list | Bell | News first, then dinners to rate with weekday and date; read ones greyed; "Fjern", "Ryd alle" | `rating_prompt_seen` | | yes |
| J3 | Påmindelser switches | Indstillinger, Påmindelser | "Påmindelser på denne enhed" master switch; 7 kinds (Tø op, Forberedelse, Start madlavningen, Madplanen starter, Ændret madplan, Bedøm aftensmad, Nye varer) locked when off; notes for install, unsupported, blocked | `push_prefs`, `save_push_subscription` | | partly: permission can be granted in Chromium, but the subscription goes to a real push service |
| J4 | Kinds saved | Toggle a kind | Survives reload and switching the device off | `push_prefs.off` | | yes |
| J5 | Push delivery | Server cron | Reminders arrive at the right time; same dinner and time grouped | `send-reminders`, `sent_reminders` | Thaw and prep times from B12 | no: real push delivery and cron timing |
| J6 | Notification opens the app | Tap a push | App opens on that dinner (`#madplan/DATE`) | `sw.ts` | | no: needs a real push |
| J7 | Install hint | iPhone not installed | "Føj til hjemmeskærm for at få påmindelser." | `isIphone`, `isStandalone` | | partly: emulate an iPhone user agent |

## K. News and changelog

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| K1 | Nyt i version | Indstillinger, "Nyt i version 0.15.0" or "Nyheder" row | "Nyheder" sheet with the latest release, coloured Nyt, Ændret, Rettet, "Tidligere versioner", "Appen er i test og kan ændre sig." | `CHANGELOG.md` at build time | `## Næste version` must not show | yes |
| K2 | Release notice | Bell after a new version | News entry with the summary; opening marks it read | localStorage `NEWS_KEY` | | yes (fresh storage shows it) |
| K3 | Dismiss news | Bell, "Fjern" | Gone until the next release | | | yes |
| K4 | Version text | Indstillinger, Appen | "Version 0.15.0, testversion" | `__APP_VERSION__` | | yes |

## L. Settings

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | Section nav | Indstillinger, Familie, Madplan, Lister, Påmindelser, Appen | Scrolls to the section | | | yes |
| L2 | Spiser ikke: kost | Madplan, "Spiser ikke": presets Alt, Pescetar, Vegetar, Vegansk, then 8 food-group pills | Preset fills the group pills; one group can be added back (vegansk med honning) | `households.avoid_groups`, `diet_allows` | B11b | yes; data review checks plans and Opskrifter afterwards |
| L3 | Allergier | 14 chips; note "Tjek altid varedeklarationen." | Plans, shelves, Opskrifter and Sous never show dishes with them | `households.allergies`, `recipe_browse.allergens` | Allergens come from ingredient mapping; unresolved lines hide allergens | yes |
| L4 | Spiser ikke: ingredienser | After the group pills: each excluded ingredient as a pill, then "+ Ingrediens", which opens the search with "(alle slags)" umbrellas; tapping an ingredient pill removes it | Same as allergies for single ingredients | `households.avoid`, `avoid_hits` | | yes |
| L5 | Vi spiser kl. | Select | Saved; tonight's card greys two hours later; reminder times follow | `households.dinner_time` | | yes |
| L6 | Køb fisk på frost | Switch, sub-label "Laks, torsk, sej, rejer" | Fish as frozen on the list, thaw reminder | `households.frozen_fish` | | yes |
| L7 | Opskriftskilder | Per site: Aldrig, Mindre, Normal, Mere | Aldrig removes the site from suggestions, Mindre 0.4x, Mere 2x; each site shows its share live, "ca. 38 % af forslagene" or "ingen forslag", from `sourceShares` | `households.source_weights` | | yes for Aldrig; weights are statistical |
| L8 | Skjulte retter | After G10 | Hidden dishes listed with "Vis igen" | `household_hidden_recipes` | | yes |
| L9 | Chat med Sous | Appen | See I12 | `person_prefs` | | yes |
| L10 | Info boxes | Info icons (in Madplan Maks tid and Køb fisk på frost) | Open on tap (phone) or hover (desktop), cream coloured | `InfoTitle.tsx` | | yes |
| L11 | Save errors | Any setting while offline | Error message, value goes back | `SaveError` | | yes (offline) |
| L12 | Sådan virker Madkabalen | Appen | `madmatik.html` in a full-screen view inside the app; back, Tilbage or Escape return to Appen | `Explainer.tsx`, CSP `frame-src` | In-page links in the frame must not add history entries | yes |

## M. PWA, offline, sync, navigation

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| M1 | Tab bar | Bottom (phone, tablet) or left rail (from 1024px) | Madplan, Lister, Opskrifter and ☰ (icon only, named "Menu"; a sheet with Indstillinger, Sæsonvarer, Sådan virker Madkabalen; Escape closes; Indstillinger opens as a page whose back button returns to the tab it came from, or Madplan after a deep link), current marked, Sous in the middle when on (an X labelled "Luk" while the chat is open); the rail has the logo and the tab names; from 1024px Sous is a round "Spørg Sous" button bottom-right | `TabBar.tsx`, `SousFab.tsx` | | yes (smoke) |
| M2 | Last page per tab | Open a list or plan, switch tab, come back | Lister and Madplan reopen the last page, or their start when it is gone; tapping the open tab goes to its start; sign-out forgets it | `madplan-last-page:*` | | yes |
| M3 | Back button | Browser back with a sheet or chat open | Closes it instead of leaving | `BackCloses`, `Sheet` | | yes (`page.goBack`) |
| M4 | Offline shell | Offline after first load | App opens from the service worker | `sw.ts` | | partly: the preview build registers the worker; reload offline in the same context |
| M5 | Auto update | New build while open | Takes the new version on the next visit | `registerSW` | | partly: needs two builds |
| M6 | Install | "Føj til hjemmeskærm" | Standalone with dark bars, icon | manifest | | no: browser install UI |
| M7 | Theme colour | Light mode | Browser top bar matches the app | `index.html` meta | | partly: read the meta tag only |
| M8 | Frames refused | App inside a frame | Renders nothing | `main.tsx` | | partly: needs a framing page, which needs a goto |

## N. Cross-cutting look and feel

| # | Feature | Reach | Works when | Data | Risks | e2e |
| --- | --- | --- | --- | --- | --- | --- |
| N1 | Light and dark | System setting | Tokens from `src/styles.css`; contrast holds in both | CSS | | partly: screenshots for the design review; no pixel assertions |
| N2 | Phone keyboard fit | Typing in sheets on phone | Suggestions and fields stay above the keyboard | `useKeyboardFit`, visual viewport | | partly: Playwright has no on-screen keyboard |

## Not e2e, and why

- **A2 Google sign-in, A6 and A7 invite links**: OAuth cannot be scripted, and links need a deep `goto`. The join logic is covered through A5.
- **G11 admin review hiding**: the test users must never be admins.
- **J5 push delivery, J6 opening from a push**: they need a real push service and the server cron. `src/sendReminders.test.ts` and `src/reminders.test.ts` cover the timing logic.
- **M6 install**: it is the browser's own UI.
- **A14 Log ud** is only excluded from the shared run, because signing out revokes the stored session that later specs use.

## Doc drift found while reading

- README.md still describes the `wish` edge function and "20 ønsker om dagen"; the function is gone and Sous replaced it.
- README.md says "Lokalt kan du logge ind med e-mail"; that is only true against a local Supabase (`isLocal`), and the e2e suite signs in through the API instead.
