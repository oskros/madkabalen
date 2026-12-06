# Phase 0: shelf-life notes on existing plans

## Verdict

**Acceptance fails.** The bar is a median of 2 or fewer "holder ikke" rows per 7-dinner plan.

- **Live data is too thin to judge.** There are 2 locked plans, both from household A, which has frozen fish on: 4 dinners (0 "holder ikke", 1 "køb den hård") and 6 dinners (6 "holder ikke"). There are no 7-dinner plans.
- **Synthetic stand-in:** 200 random 7-dinner plans. The median is 7 "holder ikke" rows with frozen fish off and 6 with it on. Hiding low-confidence rows leaves both medians unchanged (7 and 6). Only 1-3% of plans meet the bar.
- **Neither lever in the doc gets there.** Anchoring on the first dinner day gives a median of 5, and shopping one day earlier gives 10. Even adding 2 days to every keeps_days, as a sensitivity check, still gives 3.
- **The causes are plausibly perishable:** koriander, kylling, oksekød, svinekød, dild, laks, agurk, spinat and broccoli. Tomat and avocado mostly get "køb den hård". The notes are correct, but with one shopping trip per plan they are frequent: in the median plan, 4 dinners have at least one late row.
- **Small mapping and category issues** further down the list: oksuppe (from "oksesuppe", broth filed as meat, so 2 days), and spegeskinke, ostepølse, roastbeef, nakkefilet, okseculotte and kyllingelår, which have no row of their own and fall back to the meat default of 2 days. That default was not raised with the pack-date adjustment, and cured meats should keep 30 days.

Rule: `shelfNotes` in `src/shelf.ts`. Dates from the 2.4 rule (Monday of the ISO week plus day - 1), `ready_at` = first dinner - 1, so `shopDay` = first dinner - 1. "+k" is days from `shopDay` to the noted dinner.

## Live locked plans

| plan | household | week | dinners | frozen fish | holder ikke | køb den hård |
|---|---|---|---|---|---|---|
| 95772172 | A | 2026-W19 | 4 | on | 0: - | 1: avocado (+4) |
| 04b04251 | A | 2026-W50 | 6 | on | 6: broccoli (+5), champignon (+6), dild (+4), krydderurter (+5), oksekød (+4), ribs (+2) | 0: - |

| | value |
|---|---|
| plans | 2 (0 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | n/a |
| median "holder ikke" rows, all plans | 3 |
| 90th percentile "holder ikke", all plans | 6 |
| share of plans with 2 or fewer "holder ikke" | 50% |
| median "køb den hård" rows | 0.5 |
| median dinners with a "holder ikke" row | 2 |
| "holder ikke" rows by days out | +2: 1, +4: 2, +5: 2, +6: 1 |

With confidence = low hidden:

| | value |
|---|---|
| plans | 2 (0 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | n/a |
| median "holder ikke" rows, all plans | 2.5 |
| 90th percentile "holder ikke", all plans | 5 |
| share of plans with 2 or fewer "holder ikke" | 50% |
| median "køb den hård" rows | 0.5 |
| median dinners with a "holder ikke" row | 2 |
| "holder ikke" rows by days out | +2: 1, +4: 2, +5: 1, +6: 1 |

### Note causes, live

| # | ingredient | holder ikke | køb hård | keeps_days | ripe/unripe | confidence | from | median days out |
|---|---|---|---|---|---|---|---|---|
| 1 | avocado | 0 | 1 | 3 | 3/6 | high | own row | 4 |
| 2 | broccoli | 1 | 0 | 4 |  | high | own row | 5 |
| 3 | champignon | 1 | 0 | 5 |  | high | own row | 6 |
| 4 | dild | 1 | 0 | 3 |  | high | own row | 4 |
| 5 | krydderurter | 1 | 0 | 3 |  | low | own row | 5 |
| 6 | oksekød | 1 | 0 | 2 |  | medium | own row | 4 |
| 7 | ribs | 1 | 0 | 1 |  | high | own row | 2 |

## Synthetic 7-dinner plans (200)

Random mains from `recipe_browse` (has_facts, meal_type main, not hidden), with a random side when the main needs one. Not what the planner picks: no variety, season or rating weighting. A stand-in for the missing 7-dinner plans, not evidence of what households cook.

### design anchor, frozen fish off

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 7 |
| median "holder ikke" rows, all plans | 7 |
| 90th percentile "holder ikke", all plans | 10 |
| share of plans with 2 or fewer "holder ikke" | 1% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 4 |
| "holder ikke" rows by days out | +2: 4, +3: 68, +4: 186, +5: 319, +6: 422, +7: 393 |

Fish rows noted "holder ikke": 208 across 200 plans.

| # | ingredient | holder ikke | køb hård | keeps_days | ripe/unripe | confidence | from | median days out |
|---|---|---|---|---|---|---|---|---|
| 1 | koriander | 91 | 0 | 3 |  | high | own row | 5 |
| 2 | kylling | 81 | 0 | 4 |  | high | own row | 6 |
| 3 | oksekød | 79 | 0 | 2 |  | medium | own row | 4 |
| 4 | tomat | 1 | 68 | 5 | 5/8 | high | own row | 6 |
| 5 | svinekød | 50 | 0 | 2 |  | medium | own row | 5 |
| 6 | avocado | 13 | 35 | 3 | 3/6 | high | own row | 6 |
| 7 | dild | 46 | 0 | 3 |  | high | own row | 5 |
| 8 | laks | 45 | 0 | 3 |  | high | own row | 6 |
| 9 | agurk | 42 | 0 | 5 |  | high | own row | 6 |
| 10 | spinat | 41 | 0 | 4 |  | high | own row | 6 |
| 11 | broccoli | 41 | 0 | 4 |  | high | own row | 6 |
| 12 | rucola | 36 | 0 | 3 |  | high | own row | 6 |
| 13 | asparges | 36 | 0 | 3 |  | high | own row | 5 |
| 14 | brød | 33 | 0 | 4 |  | medium | own row | 7 |
| 15 | majskolbe | 32 | 0 | 2 |  | high | own row | 5 |
| 16 | squash | 31 | 0 | 5 |  | high | own row | 6 |
| 17 | torsk | 28 | 0 | 3 |  | high | own row | 5 |
| 18 | cherrytomat | 0 | 26 | 5 | 5/8 | high | own row | 7 |
| 19 | salat | 25 | 0 | 5 |  | medium | own row | 6 |
| 20 | kuller | 16 | 0 | 3 |  | high | own row | 5 |

### design anchor, frozen fish off, low confidence hidden

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 7 |
| median "holder ikke" rows, all plans | 7 |
| 90th percentile "holder ikke", all plans | 9 |
| share of plans with 2 or fewer "holder ikke" | 2% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 4 |
| "holder ikke" rows by days out | +2: 4, +3: 65, +4: 181, +5: 295, +6: 402, +7: 383 |

### design anchor, frozen fish on

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 6 |
| median "holder ikke" rows, all plans | 6 |
| 90th percentile "holder ikke", all plans | 9 |
| share of plans with 2 or fewer "holder ikke" | 2% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 4 |
| "holder ikke" rows by days out | +2: 4, +3: 65, +4: 162, +5: 284, +6: 396, +7: 374 |

Fish rows noted "holder ikke": 101 across 200 plans.

| # | ingredient | holder ikke | køb hård | keeps_days | ripe/unripe | confidence | from | median days out |
|---|---|---|---|---|---|---|---|---|
| 1 | koriander | 91 | 0 | 3 |  | high | own row | 5 |
| 2 | kylling | 81 | 0 | 4 |  | high | own row | 6 |
| 3 | oksekød | 79 | 0 | 2 |  | medium | own row | 4 |
| 4 | tomat | 1 | 68 | 5 | 5/8 | high | own row | 6 |
| 5 | svinekød | 50 | 0 | 2 |  | medium | own row | 5 |
| 6 | avocado | 13 | 35 | 3 | 3/6 | high | own row | 6 |
| 7 | dild | 46 | 0 | 3 |  | high | own row | 5 |
| 8 | agurk | 42 | 0 | 5 |  | high | own row | 6 |
| 9 | spinat | 41 | 0 | 4 |  | high | own row | 6 |
| 10 | broccoli | 41 | 0 | 4 |  | high | own row | 6 |
| 11 | rucola | 36 | 0 | 3 |  | high | own row | 6 |
| 12 | asparges | 36 | 0 | 3 |  | high | own row | 5 |
| 13 | brød | 33 | 0 | 4 |  | medium | own row | 7 |
| 14 | majskolbe | 32 | 0 | 2 |  | high | own row | 5 |
| 15 | squash | 31 | 0 | 5 |  | high | own row | 6 |
| 16 | cherrytomat | 0 | 26 | 5 | 5/8 | high | own row | 7 |
| 17 | salat | 25 | 0 | 5 |  | medium | own row | 6 |
| 18 | laks | 20 | 0 | 3 |  | high | own row | 5.5 |
| 19 | champignon | 14 | 0 | 5 |  | high | own row | 6.5 |
| 20 | svampe | 14 | 0 | 5 |  | high | own row | 6.5 |

### design anchor, frozen fish on, low confidence hidden

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 6 |
| median "holder ikke" rows, all plans | 6 |
| 90th percentile "holder ikke", all plans | 9 |
| share of plans with 2 or fewer "holder ikke" | 3% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 4 |
| "holder ikke" rows by days out | +2: 4, +3: 62, +4: 157, +5: 260, +6: 376, +7: 364 |

### anchor 1 day earlier (shop 2 days before the first dinner), frozen fish off

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 10 |
| median "holder ikke" rows, all plans | 10 |
| 90th percentile "holder ikke", all plans | 14 |
| share of plans with 2 or fewer "holder ikke" | 0% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 5 |
| "holder ikke" rows by days out | +2: 1, +3: 81, +4: 199, +5: 291, +6: 431, +7: 425, +8: 701 |

### anchor on the first dinner day, frozen fish off

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 5 |
| median "holder ikke" rows, all plans | 5 |
| 90th percentile "holder ikke", all plans | 7 |
| share of plans with 2 or fewer "holder ikke" | 11% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 3 |
| "holder ikke" rows by days out | +2: 2, +3: 66, +4: 212, +5: 319, +6: 390 |

### design anchor, frozen fish on, every keeps_days + 2 (sensitivity, not a design option)

| | value |
|---|---|
| plans | 200 (200 with 7 dinners) |
| median "holder ikke" rows, 7-dinner plans | 3 |
| median "holder ikke" rows, all plans | 3 |
| 90th percentile "holder ikke", all plans | 4 |
| share of plans with 2 or fewer "holder ikke" | 49% |
| median "køb den hård" rows | 1 |
| median dinners with a "holder ikke" row | 2 |
| "holder ikke" rows by days out | +4: 3, +5: 63, +6: 183, +7: 280 |

Fish rows noted "holder ikke": 50 across 200 plans.

| # | ingredient | holder ikke | køb hård | keeps_days | ripe/unripe | confidence | from | median days out |
|---|---|---|---|---|---|---|---|---|
| 1 | tomat | 0 | 68 | 5 | 5/8 | high | own row | 6 |
| 2 | koriander | 52 | 0 | 3 |  | high | own row | 6.5 |
| 3 | avocado | 0 | 48 | 3 | 3/6 | high | own row | 6 |
| 4 | oksekød | 45 | 0 | 2 |  | medium | own row | 6 |
| 5 | kylling | 32 | 0 | 4 |  | high | own row | 7 |
| 6 | svinekød | 32 | 0 | 2 |  | medium | own row | 6 |
| 7 | cherrytomat | 0 | 26 | 5 | 5/8 | high | own row | 7 |
| 8 | dild | 23 | 0 | 3 |  | high | own row | 6 |
| 9 | rucola | 23 | 0 | 3 |  | high | own row | 6 |
| 10 | brød | 21 | 0 | 4 |  | medium | own row | 7 |
| 11 | spinat | 18 | 0 | 4 |  | high | own row | 7 |
| 12 | majskolbe | 18 | 0 | 2 |  | high | own row | 6 |
| 13 | asparges | 15 | 0 | 3 |  | high | own row | 6 |
| 14 | broccoli | 14 | 0 | 4 |  | high | own row | 7 |
| 15 | laks | 11 | 0 | 3 |  | high | own row | 6 |
| 16 | mango | 0 | 10 | 3 | 3/6 | high | own row | 5.5 |
| 17 | pære | 0 | 10 | 3 | 3/6 | high | own row | 5.5 |
| 18 | brøndkarse | 9 | 0 | 2 |  | medium | own row | 6 |
| 19 | pak choy | 8 | 0 | 3 |  | medium | own row | 6.5 |
| 20 | lam | 7 | 0 | 4 |  | high | own row | 7 |

