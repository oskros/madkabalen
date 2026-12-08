# Probe baseline

First run: 2026-12-08, live catalogue, read-only connection. 30,835 recipes, 29,388 visible (`not hidden`); 17,153 visible mains. Every probe looks at visible recipes only, since hidden ones never reach a family. Each probe returns `id, name, host, detail`; the count is the number of rows and the examples are the first three by `md5(id)`, so a rerun on unchanged data gives the same three.

"Precision" is my judgement from reading the hits, not a measured number. A later run is compared against these counts: a rise needs a look, a fall should match a known fix.

| Probe | Count | Precision | Verdict |
| --- | ---: | --- | --- |
| 01 times | 11 | high | Real, small. |
| 02 quick needs prep | 10 | mixed | About 3 real; the rest say "gerne" or offer leftovers. |
| 03 quick shelf supply | 4.7 % | exact | Explains a thin "Hurtigt i aften" on `main`. |
| 04 meal type | 11 | low | About 3 real. |
| 04b dinner typed other | 315 | low | Mostly lunch and brunch, rightly `other`; needs judgement. |
| 05 few ingredients | 39 | high | Real: grocery lists for these are incomplete. |
| 06 ingredient lines | 18 | high | Real: lines cut at a comma, mostly femina.dk. |
| 07 mojibake | 0 | n/a | Clean. |
| 08 names | 229 | high | Real; gastromad.dk glued subtitles lead. |
| 09 duplicates | 9 | high | Real copies, including across femina.dk and spisbedre.dk. |
| 10 source links | 79 | high | All 79 are nemlig.com recipes already marked dead. |
| 11 diet facts | 666 | high | Ingredient lines that do not resolve, mostly gastromad.dk and gastromand.dk. |
| 11b diet groups | 354 | high | **Most important.** Diet rules miss meat or fish in these dishes. |
| 12 pre-prep | 104 | high | Real: 78 longer than 3 days, 26 notes without minutes. |
| 13 unmapped lines | 1,477 | exact | Expected 0. The cause behind 11 and 11b: the gastro sites' lines never got aliases. |

## 01-times: 11

Breakdown: 6 wait more than 2 days, 5 have no working time.
By host: femina.dk 5, spisbedre.dk 3, aarstiderne.com 2, gastromad.dk 1.

- `c-sar-de-light` Cæsar de light (femina.dk): prep 0, cook null, passive 5.
- `spidsbryst-sous-vide` Spidsbryst Sous Vide (gastromad.dk): passive 4325 min.
- `sauerkraut-hjemmelavet-surk-l-med-citron-og-mynte` Sauerkraut (spisbedre.dk): passive 8640 min, as a main or side.

## 02-quick-needs-prep: 10

Quick means what "Hurtigt i aften" uses: at least 1 working minute, at most 30 in total, no pre-prep. A looser first version that matched any "marinade" gave 111 hits, nearly all a dressing used right away, so the catalogue's pre-prep extraction holds up well.
By host: femina.dk 3, madogdrikke.rema1000.dk 2, spisbedre.dk 2, aarstiderne.com 1, samvirke.dk 1.

- `flutes-med-parmesandrys` (rema1000): "egner sig ikke til at blive gemt til næste dag". False positive.
- `mad-til-2-dage-laks` (femina.dk): needs "laks fra dagen før". Real.
- `burgerbolle-med-ble-slaw-og-ribbensteg` (rema1000): rests from the day before, optional.

Also real: `vitello-tonnato-sandwich` needs a roast from the day before.

## 03-quick-shelf-supply: 798 of 17,153 mains are quick (4.7 %)

On `main`, `shelfPicks.ts` asks `plan_candidates` for 100 candidates and keeps the quick ones in the browser, so the shelf holds about 5 of its 12 places, fewer when diet rules or allergies shrink the pool. Branch `quick-shelf` (commit 3d0385c, not merged) fetches quick candidates from the server instead. The phase 2 Explore spec should check that the shelf has 12 cards.

## 04-meal-type: 11

Mains whose head noun is a dessert, drink, sauce or condiment. By name, meal types are mostly right.

- `nøddekage-med-flødeskum-og-stikkelsbærkompot` (spisbedre.dk): a cake as a main. Real.
- `sød-sur-rapsoliedressing-til-laks-og-kartofler` (samvirke.dk): a dressing as a main. Real.
- `kyllingeleverparfait` (samvirke.dk): a starter as a main. Real.

The rest are savoury muffins and dishes with a dip on the side, which are fine.

## 04b-dinner-typed-other: 315

Recipes typed `other` with a meat or fish main protein, at least 6 ingredient lines and 15 to 120 minutes. They never reach a plan. Most are lunch, brunch or smørrebrød, which belong under `other`, so treat this as a list to review, not a list of errors.
By host: spisbedre.dk 123, samvirke.dk 41, femina.dk 28, valdemarsro.dk 28, gastromand.dk 27.

- `rugbr-dstoast-med-kylling-og-pesto` (mummum.dk): rightly other.
- `gravad-laks-med-sennepsfr-og-dild` (femina.dk): rightly other.
- `serranohorn-med-fl-deost` (nemlig.com): rightly other.

## 05-few-ingredients: 39

By host: skagenfood.dk 12, mummum.dk 6, spisbedre.dk 5, gastromad.dk 5, samvirke.dk 4.

- `p-lse-i-sv-b` Pølse i svøb (mummum.dk): 2 lines.
- `tagliatelle-hjemmelavet-pastab-nd` (gastromad.dk): 1 line, "1 portion pastadej". The name also has a glued subtitle.
- `oksefilet-med-bagte-jordskokker-chips-...` (skagenfood.dk): 1 line, "700 g oksefilet", for a dish with 5 components.

## 06-ingredient-lines: 18

All 18 end in a dangling comma, which means the scraper cut the line. No HTML entities, tags or placeholders were found.
By host: femina.dk 13, samvirke.dk 2, valdemarsro.dk 2, skagenfood.dk 1.

- `claus-meyer-orange-chokoladekage`: "350 g Valrhona Caraïbe 66 %,".
- `claus-meyer-orange-chokoladekage`: "250 g mandelmel eller finthakkede,".
- `friske-for-rsruller-med-nakkekoteletter` (valdemarsro.dk): "1 håndfuld frisk koriander,".

## 07-mojibake: 0

No wrongly decoded text in names, ingredients, methods or pre-prep notes.

## 08-names: 229

Breakdown: 97 trailing full stop, 87 glued subtitle, 38 serving count the app does not strip ("Til 10 portioner: ..."), 4 trailing colon, 3 all capitals.
By host: gastromad.dk 84, skagenfood.dk 52, gastromand.dk 40, aarstiderne.com 27, nemlig.com 15.

- `laks-en-papilotte-med-estragon-squash-og-spinat-med-ris` (skagenfood.dk): trailing full stop.
- `laksemousse-nem-opskrift-med-r-get-laks` "Laksemousse Nem opskrift med røget Laks" (gastromad.dk): glued subtitle.
- `pitabr-d-med-kylling-og-gr-nt-fra-9-mdr` "... - fra 9 mdr." (nemlig.com): trailing full stop, and a baby-food age in a dinner name.

Others: "Adventskalderen:", "SILD MED RAMSLØGSCREME OG SMILENDE ÆG", "Whiskysauce Den bedste sauce af whisky".

## 09-duplicates: 9 groups

Same normalised name and the same resolved ingredient set.
By host: femina.dk with spisbedre.dk 4, nemlig.com 3, gastromand.dk 2.

- `spaghetti-carbonara-med-et-tvist` and `...-2` (gastromand.dk).
- `pita-pizza-med-pesto-og-artiskokhjerter` and `pitapizza-...` (femina.dk and spisbedre.dk, the same publisher).
- `citron-kylling-med-kartofler-og-oliven` and `citronkylling-...` (femina.dk and spisbedre.dk).

## 10-source-links: 79

All 79 are nemlig.com recipes with `source_dead`, which the app already shows without a link. No visible recipe lacks a link, uses a non-http link, points to a host other than its `source_host`, or shares its URL with another. Whether a link still answers cannot be checked in SQL; see PLAN.md.

## 11-diet-facts: 666

Breakdown: 600 have a meat or fish main protein but no meat or fish among the resolved ingredients (red meat 225, pork 148, fish 121, poultry 106); 61 have main protein `none` with meat or fish in them (mostly bacon as a topping); 5 plant milks and vegan cheese sit in the dairy or cheese category while flagged vegan.
By host: gastromad.dk 279, gastromand.dk 278, skagenfood.dk 47, spisbedre.dk 15, samvirke.dk 10. Both gastro sites are new, so their ingredient lines mostly have no alias yet.

- `stifado-2` Stifado (gastromad.dk): main protein red meat, no meat resolved.
- `b-f-stroganoff-la-gastromand` (gastromand.dk): the same.
- `b-f-og-citrongr-shvidl-gsdip` (gastromand.dk): the same.

## 11b-diet-groups: 354

The diet rules (Kost, Spiser ikke, allergies) read `recipe_browse.food_groups`. In these dishes the main protein is meat or fish, but the food groups leave it out, so a family that does not eat it can still be offered the dish in plans, under Opskrifter and by Sous. This probe matters most for families.
Breakdown: red meat 143, pork 116, poultry 65, fish 30. By host: gastromand.dk 175, gastromad.dk 119, skagenfood.dk 29, spisbedre.dk 10, samvirke.dk 6.

- `stifado-2` Stifado (gastromad.dk): red meat, food groups `{}`.
- `havbars-i-saltdej` (gastromand.dk): fish, food groups `{egg}`.
- `hamburgerkoteletter-med-irske-kartoffelpandekager-...` (skagenfood.dk): red meat, food groups `{dairy, pork}`.

Others: Ćevapi `{}`, Souvlaki `{}`. "Spaghetti alla Marinara" has main protein fish, which is likely wrong in itself.

## 12-pre-prep: 104

Breakdown: 78 longer than 3 days ahead, 26 with a note but no minutes, none with minutes but no note.
By host: spisbedre.dk 39, aarstiderne.com 17, gastromand.dk 14, skagenfood.dk 8, gastromad.dk 6.

- `hjemmelavet-bacon` (gastromand.dk): 15,120 min (10 days). It is real, but as a dinner it cannot fit a plan.
- `rabarber-med-chili` (aarstiderne.com): 20,160 min of fermenting.
- `fisk-i-papir-med-gr-nt` (skagenfood.dk): 7,200 min for pickled apples and onions on a weeknight fish dish. Plans, reminders and the hourglass would ask for this 5 days ahead.

## 13-unmapped-lines: 1,477

Recipes with at least one ingredient line that has no `ingredient_aliases` row; expected 0. Every rule that reads ingredients (food groups, umbrellas, named avoids, vegetarian and pescetarian flags) skips such a line.
By host: gastromad.dk 773, gastromand.dk 700, madogdrikke.rema1000.dk 2, aarstiderne.com 1, nemlig.com 1. The two gastro sites were scraped on 2026-12-05/07 without mapping their lines.

- `wednesdays-whisky-old-fashioned-elijah-craig` (gastromand.dk): 5 unmapped, e.g. "1 par små cocktail glas".
- `stifado-2` Stifado (gastromad.dk): 10 unmapped, the beef among them.
- `b-f-stroganoff-la-gastromand` (gastromand.dk): 7 unmapped.
