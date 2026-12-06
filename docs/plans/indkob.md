# Lister: standing shopping lists

Goal: the app replaces Listonic as the household's everyday lists, with the meal plan feeding the shopping list automatically.

## Decisions (December 2026)

- **Several lists per household, one default.** The default list ("Indkøb") is the one the meal plan feeds. Families also keep lists like Byggemarked, Have, Fryser, Ønsker and Date ideer.
- **List type is set once, guessed from the name.** "Sortér efter butik" on: store categories, bought items drop down, learned store order. Off: a plain list in your own order. One switch per list, never re-guessed behind your back.
- **The meal plan is linked automatically.** Each dish's ingredients land on the default list, tagged with the dish and day. Swapping a dish updates only its unchecked items.
- **Pantry step before plan items join the list.** Locking the plan puts its items on the default list as waiting rows. "Hvad har I allerede?" lists them; tapping one marks it as had, so it stays off the list and the plan never adds it again. Staples and kitchen equipment start marked. "Tilføj resten" puts the rest on the list, "Tilføj alt" everything. After a dish swap only the new items wait, shown as "N nye varer fra madplanen". Unlocking the plan removes its open plan rows.
- **Same thing from several places is one row showing its parts.** For example "Mælk 1,5 l" with "1 l dig · 5 dl Pandekager (tor)" underneath. Checking the row checks all its parts. You can split a row apart.
- **Lister is its own tab in the bottom bar.** The Madplan/Indkøbsliste switch in Uge goes away.

## Phases

1. **Lists and items.**
   - Data model: `shopping_lists`, `list_items`, `household_item_categories`.
   - The Lister tab with list switcher.
   - Type to add, with suggestions from history and the ingredient catalog.
   - "2 l mælk" parsing.
   - Automatic category that remembers corrections.
   - Check off with undo, "Ryd købte".
   - Who added or checked an item.
   - Live sync with a visible sync status.
2. **Meal plan link.**
   - Plan items are reconciled into the default list.
   - Rows are grouped by ingredient key and show their parts.
   - Pantry ("Har du nok af?") and equipment sections apply to plan items.
3. **Learned store order.** Category order per household, learned from the order items are checked off.
4. **Offline.** Changes are queued locally and replayed when back online. A conflict on one item goes to the last write.
5. **Notifications.** Web push when someone else adds to a list, and a prep reminder the evening before a dish that must be started ahead (e.g. 20:00, "I morgen: læg kikærter i blød"). Each can be turned off on its own. On iPhone this needs the app installed on the home screen.

## Not now

Prices, photos, recipe scanning, sharing a list outside the household, change history.
