# Madkabalen

The app is called Madkabalen, served from the repo `oskros/madkabalen` at the Pages URL `/madkabalen/`. File names, storage keys, hash routes and other code identifiers keep `madplan`, so old links and cached data keep working. In copy, "madplan" is the ordinary noun for a meal plan, and Madplan is also the name of a tab: only the app's own name is Madkabalen.

## Status: UAT

The app is in user acceptance testing with a small group of invited families. Breaking changes are allowed: UI, settings, data shapes and behaviour can change without keeping backwards compatibility or migrating old client state. Say what changed in the changelog. This ends at 1.0.0.

## UI copy: short and plain

All text in the app is Danish and as short as it can be while staying clear. Name the action or the thing, nothing more: "Bedøm opskrift", not "Bedøm aftensmaden fra i går"; "Intet nyt.", not "Der er ikke noget nyt." Buttons are a verb plus an object at most ("Slet madplanen", "Bedøm opskrift"). Headings and labels are a few words. Hints are one short sentence. No explaining why, no addressing the reader with "du" unless the sentence fails without it, no filler words ("nu", "her", "bare"). Sentence case, no all caps, no em dashes. When unsure, cut words until it stops making sense, then add one back.

A lot of text is a sign of bad design. If a screen needs a hint or a long label to be understood, change the design until it does not.

## Changelog: every change

Every push to `main` deploys, so users get a change as soon as it is pushed. In the same commit as any change a user can notice, add a bullet under `## Næste version` at the top of `CHANGELOG.md`, in a `### Nyt`, `### Ændret` or `### Rettet` group. This includes database and chat changes users notice, even though the schema lives in another repo.

Write in Danish for the families testing the app: what they notice, not how it was built. One bullet per change, one plain sentence that a family member who has not seen the feature understands without the app in front of them: what you can now do or what changed, and where, using the on-screen names. Clarity first, then brevity: typically 5-12 words. Put every on-screen label of a control, tab or setting in brackets, `[Byt alle]`, and the way to a setting as a path, `[Indstillinger › Appen › Vis kalorier]`, checked against the code; Nyheder shows them in bold, and a label that no longer exists stays plain. No filler, no "nu", no long why or how. Example: "Skjul en ret, så den ikke bliver foreslået igen." not "Skjul retter." Changes nobody notices (refactors, tests, tooling) get no entry.

## Releases: when it is worth announcing

The app reads `CHANGELOG.md` at build time. A release shows every user a notification under the bell and lists the notes under Nyheder, so cut one when the collected changes are worth interrupting people for, not after every fix. Until then, entries wait under `## Næste version`, which the app does not show.

To release:

1. Catch what was missed: read `git log <last tag>..HEAD` here, and, if you have the private oar_configs repo, the migrations added to its `alembic/versions/` since the last tag's date. Add bullets under `## Næste version` for anything users notice that has none.
2. Rename `## Næste version` to `## X.Y.Z - YYYY-MM-DD` and put a fresh empty `## Næste version` above it.
3. Under the new heading, a `### Højdepunkter` group holds 1-3 lines `- **Headline:** Subtitle.`: a 2-4 word feature name and one plain sentence on what families can now do. Only new features people need to know about; a fix only if families felt the bug; no UI or layout facts and no fine print. Fold UI changes into at most one `**Mindre justeringer:**` line, which is the only highlight of a release with no such feature. The notification and the folded release row show the headlines joined with ` · `, and Nyheder shows the highlights and folds every bullet behind Se alle. Draft them under `## Næste version` as changes land.
4. Pick the level from the bullets being released, and state it with a one-line reason when reporting the release:
   - **Major:** something users relied on is removed or works differently enough that they must relearn it, or their saved data changes shape (e.g. weekly plans becoming dated plans).
   - **Minor:** anything new or changed that users notice, with nothing taken away.
   - **Patch:** only fixes under `### Rettet`.
   While on 0.x, a major-level change bumps minor; leaving 0.x for 1.0.0 is the owner's call, not a consequence of any single change.
   Set `version` in `package.json` and `package-lock.json` to X.Y.Z. `src/changelog.test.ts` fails if the newest release and the package version differ, or a release's highlights break the rule in step 3.
5. Commit, push, and once the Pages deploy succeeds, tag it: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.

## Ingredient changes: carry shopping-list lines along

Shopping-list lines from a locked madplan are matched to the plan by ingredient key. A migration that changes which ingredient a recipe line maps to (new ingredient, moved alias, merge) must rekey the `list_items` of plans that are still running, keeping `checked_at`, `have_at` and `pending`. Otherwise the app drops lines people marked as had and asks about them again as new.

## Guards: keep them in place

These protect other households' data and the shared budget. A change that touches one of them must keep the rule, and a new feature of the same kind needs the same guard.

- **Live sync is private Broadcast.** Lists and plans sync over the private topics `user:<uid>:lists` and `user:<uid>:plans`, filled by the `*_broadcast` triggers in the database. Do not use `postgres_changes` or add tables to the `supabase_realtime` publication. A table that needs live sync gets a broadcast trigger and a client handler. `broadcast_list_change()` repeats the visibility rule of `shopping_lists` and `list_items` (household members; a private list only its creator), so a change to that rule must change both. Wrap large data migrations on these tables in `disable trigger` / `enable trigger`.
- **Sous admission.** `begin_llm_request` runs before any context query and returns 0, or -1 to -4 (off, global cap, personal budget, already answering). Every 0 is followed by exactly one `end_llm_request`, before the final stream event. Request logic lives in `supabase/functions/chat/handler.ts` with a test in `src/chatHandler.test.ts`.
- **Sous voice.** Audio goes only to our own functions, never straight to OpenAI from the app: uploads to `chat` (`/chat/transcribe`, `supabase/functions/chat/voice.ts`), live dictation over the `listen` WebSocket (`supabase/functions/listen/relay.ts`), which passes on only audio, commit, finish and cancel and sets the OpenAI session itself. Each recording passes the same `begin_llm_request` / `end_llm_request` admission (exactly one end on every exit path) and records its cost and seconds with `record_llm_usage`, so it counts against the Sous budget; `listen` also cuts a recording at what is left of the day budget. Audio and transcripts are never logged or stored. Tests in `src/chatVoice.test.ts` and `src/chatListen.test.ts`.
- **Sous writing tools.** Removing an allergy, a diet rule or an excluded ingredient needs the person's own message to name it, and writing to a shared list after reading a private one needs the list named (`AppEnv.asked`). A new writing tool needs the same kind of gate. Tool errors are per-tool results; never leave a write without its undo card. Cards never show recipes the household hid or whose source it turned off.
- **Content Security Policy.** Built in `vite.config.ts` with exact paths. A new asset path, a Supabase API other than rest, auth, functions and realtime, or a new origin needs a CSP change. Never load third-party scripts. A local `vite preview` needs `VITE_APP_ORIGIN=http://localhost:4173`.
- **Client storage.** New per-household or per-user `localStorage` keys go in the `forgetLists` pattern in `src/listSync.ts`, so sign-out clears them; anything holding unsent work also counts in `hasUnsent`. Hash routes accept ids only from `[A-Za-z0-9_-]`. The app does not render inside a frame.
- **Invites.** Links use `#join=CODE` (`?join=` still accepted). The code waits in sessionStorage `madplan-join` and never goes into the OAuth `redirectTo`.
- **Database side** (migrations in the private oar_configs repo): new tables get no grants by default, so a migration grants explicitly and enables row-level security; `recipes` is readable column by column, so `select('*')` on it fails and a new column needs a grant; write ceilings raise `MP413`; `recipes.source_dead` hides a dead source link while `source_url` stays.
- **Edge function imports** are pinned to exact versions; the Supabase CLI ignores `deno.lock`. CI (`ci.yml`) runs tsc and vitest on every pull request, which Dependabot security updates rely on.

## Shared logic

Rules the planner and Sous both apply live once in `supabase/functions/_shared`; `docs/shared-logic.md` lists where each rule lives and what guards it.

## Design: principles from the redesign

The full decision log is `/home/oar/madplan-handoff/redesign/DECISIONS.md`; these are the rules it settled on. Screenshots in light and dark go to the owner before a visual change ships.

**Card table.** White cards on a cool neutral page are the things you act on: dishes, lists, recipes, settings entries. Deep green is the frame: the bar, ink and the selected state. Beet is spent only on the one primary action per screen, the current tab and badge counts.

**Flat means static.** A surface in the page colour, with no edge and no shadow, is never tappable, in both themes. Anything tappable is a card, a button, a chip or a link. A tint does not make a control.

**One colour, one job.**
- Links and focus rings are green, destructive is rust, and disabled is neutral grey with a dashed edge, never faded opacity.
- Amber means time only: start times, prep and over-time.
- Selected is a deep-green fill with a check.
- Tonal fills (`--tonal`/`--on-tonal`) mark status and confirmation: the Gemt chip, the news pill, the strip tile.
- Settings for the whole plan (the rules entry and Fra fryseren) sit on a raised tonal card with edge, shadow and chevron, so they read apart from the dishes. A tonal fill without edge and shadow stays status-only.
- Kale (`--kale`/`--on-kale`) marks done, and also fills the round icon badge of those plan-settings cards.
- Category colour is a small marker (tile, dot, label) in four protein families, never a card fill, tint or border. A festmenu's Ost and sweet courses (Dessert, Petit four) carry a course badge in two more colours, cheese and dessert, since they mark the course, not a protein.

**One look per control kind.**
- The primary is filled beet. A secondary is an outlined pill (Byt, Byt alle), and a tertiary is a quiet link button.
- A dashed outline marks a draft or an empty slot (Forslag, an empty evening), never an action.
- Fields and field buttons are 48 px, and touch targets are at least 44 px.

**Actions stay at the bottom.** A screen's bottom actions sit in the action strip, and sheets keep theirs in the footer. The one exception is Ret vare's Gem in the top bar, so it stays above the keyboard.

**Calm over decoration.** The owner judged the louder rounds worse than live. When unsure, keep live's pattern, cut what tells the user nothing, and take a pattern from an existing app, never its look. Image-free; Sous keeps its own gold identity.

**Contrast is the floor, not the review.** `contrast.test.ts` holds text at 4.5:1, UI parts at 3:1, and cards stepping off the page (dark at least 1.4:1). Dark mode climbs an elevation ladder: page, card, raised, popover.

## Styling: components own their look

A shared component (`PageHeader`, `BellButton`, `NavRows`, `Sheet`, `AddRow`, `Stars`, `.btn`, `.icon-btn`, `.chip`) is styled only in its own stylesheet, which the component imports and no other module does. A page may place one (margin, flex, grid placement, order) but never paint or size it, or reach inside it. A new look is a prop or modifier class on the component. The primitives (`.btn`, `.icon-btn`, `.chip`, `.link-btn`, `.seg`) live in `primitives.css`, with their modifiers (`.btn.primary/.small/.tiny/.large/.ghost/.danger/.danger-fill/.edge`, `.icon-btn.quiet/.small/.tiny/.mini/.on-color`, `.chip.small/.tinted`, `.link-btn.small/.with-icon/.danger`, `.seg.wrap/.fit`). `Sheet` takes `size`, `pop`/`popWidth`/`popBare`, a sticky `footer`, `tall` (keeps its full height on a phone whatever it holds) and `page`: on a phone a page sheet fills the screen, its title scrolls with the content, and it closes from a small X pinned at its top right, over the photo when there is one; on desktop it stays a centred sheet with its X. `xl` and `full` are pages by default; use `page` for content people read or work in (a recipe, the recipe form, Nyheder) and keep confirms and short pickers as bottom sheets. On a phone a bottom sheet also closes by dragging its top bar down; pages do not drag. Every sheet traps Tab, returns focus to its opener, and Escape or the back button closes only the top one; `StarRating` takes `size` and `showEffect`; `IngredientSearch` takes `inline`. No `:root` or doubled-class bumps, no `!important` outside reduced motion, no `:has()` that keys on another page's markup.

`src/cssBoundaries.test.ts` enforces this for the classes in its `OWNED` map, so a new shared component goes in that map. Its lists of today's violations, unused classes and shared imports only shrink: fix one, delete its line. A styling refactor attaches a zero-diff run: `npm run visual` before and after with `VISUAL_DIR` and `VISUAL_STYLES=1` set, then `npm run visual:compare -- <before> <after> <out>`. The style dumps catch what pixels miss: hover, press and focus states, and cascade-order flips on elements no screenshot reaches.

## Code style: constants

Module-level fixed values (numbers, strings, regexes, lookup tables, limits) are SCREAMING_SNAKE_CASE, e.g. `NEIGHBOURS_MAX`, `HOUR_MS`. Mutable module state, functions and components keep camelCase or PascalCase.
