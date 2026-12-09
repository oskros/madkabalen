import type { PlanSettings } from '../../src/types'

export type Dish = {
  id: string
  name: string
  source_url: string | null
  source_host: string | null
  active_minutes: number
  passive_minutes: number | null
  total_minutes: number
  pre_prep_minutes: number | null
  meal_type: string | null
  needs_side: boolean
  main_protein: string | null
  proteins: string[]
  heroes: string[]
  is_vegetarian: boolean
  is_vegan: boolean
  is_pescetarian: boolean
  dish_type: string[]
  tags: string[]
  season_hits: string[]
  rating: number | null
  ingredient_names: string[]
}

export type Day = { date: string; diet: DietDay; shown_diet: DietDay; main: Dish | null; side: Dish | null }

type DietDay = 'veg' | 'vegan' | 'pesc' | null

export type Stats = {
  empty_days: number
  main_protein_repeats: number
  protein_repeats: string[]
  consecutive_shared: string[]
  distinct_main_proteins: number
  sides: number
  needs_side_without_side: number
  side_on_complete_main: number
  minutes_min: number
  minutes_max: number
  minutes_median: number
  over_total_limit: number
  over_active_limit: number
  pre_prep_days: number
  top_host_share: number
  hosts: Record<string, number>
  season_hits: number
  dish_type_max: number
  dish_type_consecutive: number
  cuisines: string[]
  cuisine_tagged: number
}

export type PlanRecord = {
  id: string
  group: string
  run: number | null
  settings: PlanSettings
  retried: boolean
  pools: Record<string, number>
  household: Record<string, unknown> | null
  days: Day[]
  stats?: Stats
}

const dishes = (d: Day) => [d.main, d.side].filter((x): x is Dish => x !== null)
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0
}
/** Cuisine as some sources tag it; the catalogue has no cuisine field, so this only measures what tags cover. */
const CUISINE_TAGS: Record<string, string> = {
  Asiatisk: 'asian', asiatisk: 'asian', Thai: 'asian', thailandsk: 'asian', Kinesisk: 'asian', Japansk: 'asian', Indisk: 'indian', indisk: 'indian',
  Italiensk: 'italian', italiensk: 'italian', Mexicansk: 'mexican', mexicansk: 'mexican', Dansk: 'danish', dansk: 'danish', Fransk: 'french', fransk: 'french',
  Græsk: 'greek', 'Mellemøstlig': 'middle_east', mellemøstlig: 'middle_east', Spansk: 'spanish', Amerikansk: 'american', amerikansk: 'american',
}
const cuisinesOf = (d: Dish) => [...new Set(d.tags.map((t) => CUISINE_TAGS[t]).filter(Boolean))]

/** The matrix sets one limit on every evening, or none. */
const maxLimit = (s: PlanSettings): number | null => Object.values(s.limits ?? {})[0] ?? null

function countBy(xs: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const x of xs) out[x] = (out[x] ?? 0) + 1
  return out
}

const repeats = (xs: string[]) => [...new Set(xs.filter((x, i) => xs.indexOf(x) !== i))]

export function planStats(p: PlanRecord): Stats {
  const mains = p.days.map((d) => d.main).filter((x): x is Dish => x !== null)
  const limit = maxLimit(p.settings)
  const hosts: Record<string, number> = {}
  for (const d of p.days.flatMap(dishes)) hosts[d.source_host ?? '?'] = (hosts[d.source_host ?? '?'] ?? 0) + 1
  const counted = Object.values(hosts)
  const consecutive: string[] = []
  for (let i = 1; i < p.days.length; i++) {
    const before = new Set(dishes(p.days[i - 1]).flatMap((x) => [...x.heroes, ...x.proteins]))
    for (const h of new Set(dishes(p.days[i]).flatMap((x) => [...x.heroes, ...x.proteins]))) if (before.has(h)) consecutive.push(`${p.days[i].date}:${h}`)
  }
  const mainProteins = mains.map((m) => m.main_protein ?? 'unknown').filter((x) => x !== 'none')
  return {
    empty_days: p.days.filter((d) => !d.main).length,
    main_protein_repeats: mainProteins.length - new Set(mainProteins).size,
    protein_repeats: repeats(mains.flatMap((m) => [...new Set(m.proteins)])),
    consecutive_shared: consecutive,
    distinct_main_proteins: new Set(mains.map((m) => m.main_protein ?? 'unknown')).size,
    sides: p.days.filter((d) => d.side).length,
    needs_side_without_side: p.days.filter((d) => d.main?.needs_side && !d.side).length,
    side_on_complete_main: p.days.filter((d) => d.main && !d.main.needs_side && d.side).length,
    minutes_min: Math.min(...mains.map((m) => m.total_minutes)),
    minutes_max: Math.max(...mains.map((m) => m.total_minutes)),
    minutes_median: median(mains.map((m) => m.total_minutes)),
    over_total_limit: limit ? p.days.filter((d) => d.main && d.main.total_minutes > limit).length : 0,
    over_active_limit: limit ? p.days.filter((d) => d.main && d.main.active_minutes > limit).length : 0,
    pre_prep_days: mains.filter((m) => (m.pre_prep_minutes ?? 0) > 0).length,
    top_host_share: counted.length ? Math.max(...counted) / counted.reduce((a, b) => a + b, 0) : 0,
    hosts,
    season_hits: new Set(p.days.flatMap(dishes).flatMap((x) => x.season_hits)).size,
    dish_type_max: Math.max(0, ...Object.values(countBy(mains.flatMap((m) => m.dish_type)))),
    dish_type_consecutive: mains.filter((m, i) => i > 0 && m.dish_type.some((t) => mains[i - 1].dish_type.includes(t))).length,
    cuisines: [...new Set(mains.flatMap(cuisinesOf))],
    cuisine_tagged: mains.filter((m) => cuisinesOf(m).length).length,
  }
}

const MEAT_OR_FISH = new Set(['red_meat', 'pork', 'poultry', 'fish'])
const FISH_GROUPS = new Set(['fish'])
function avoided(d: Dish, avoid: string): boolean {
  if (avoid === 'fisk') return FISH_GROUPS.has(d.main_protein ?? '') || (d.is_pescetarian && !d.is_vegetarian)
  return d.ingredient_names.includes(avoid) || d.heroes.includes(avoid) || d.proteins.includes(avoid)
}

/** planDiets on the finished plan, which the plan screen shows, places diet labels by the main alone. */
export const KNOWN_LABEL_BUG = 'shown as'

const DIET_RULES: Record<'veg' | 'vegan' | 'pesc', [string, (x: Dish) => boolean]> = {
  veg: ['vegetarian', (x) => x.is_vegetarian],
  vegan: ['vegan', (x) => x.is_vegan],
  pesc: ['fish', (x) => x.is_pescetarian || x.is_vegetarian],
}

/** Rules a plan must never break; each line names the date and the rule. */
export function violations(p: PlanRecord): string[] {
  const out: string[] = []
  const ids = p.days.flatMap(dishes).map((d) => d.id)
  for (const id of repeats(ids)) out.push(`${id} twice in one plan`)
  for (const d of p.days) {
    const at = d.date
    if (!d.main) {
      out.push(`${at}: no main`)
      continue
    }
    if (d.main.meal_type !== 'main') out.push(`${at}: main ${d.main.id} is ${d.main.meal_type}`)
    if (d.side && d.side.meal_type !== 'side') out.push(`${at}: side ${d.side.id} is ${d.side.meal_type}`)
    for (const x of dishes(d)) {
      if (d.diet && !DIET_RULES[d.diet][1](x)) out.push(`${at}: ${x.id} breaks the planned ${DIET_RULES[d.diet][0]} day`)
      if (d.shown_diet && d.shown_diet !== d.diet && !DIET_RULES[d.shown_diet][1](x)) out.push(`${at}: ${x.id} ${KNOWN_LABEL_BUG} a ${DIET_RULES[d.shown_diet][0]} day`)
      for (const a of p.settings.avoid) if (avoided(x, a)) out.push(`${at}: ${x.id} contains avoided ${a}`)
    }
    for (const x of dishes(d)) if (x.is_vegetarian && MEAT_OR_FISH.has(x.main_protein ?? '')) out.push(`${at}: ${x.id} is marked vegetarian but its main protein is ${x.main_protein}`)
    if (d.main.is_vegetarian && d.side && !d.side.is_vegetarian) out.push(`${at}: meat side ${d.side.id} with vegetarian main`)
    if ((p.settings.sides ?? 'needed') === 'needed' && d.side && !d.main.needs_side) out.push(`${at}: side on a complete main`)
  }
  const wanted = p.settings.vegDays + p.settings.veganDays + p.settings.pescDays
  const got = p.days.filter((d) => d.diet).length
  if (got !== Math.min(wanted, p.days.length)) out.push(`${got} diet days, wanted ${wanted}`)
  for (const i of p.settings.include) if (!p.days.flatMap(dishes).some((x) => x.ingredient_names.includes(i))) out.push(`include ${i} missing`)
  return out
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)} %` : 'n/a')
const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : 'n/a')

function jaccard(a: Set<string>, b: Set<string>) {
  const inter = [...a].filter((x) => b.has(x)).length
  return inter / (a.size + b.size - inter || 1)
}

export function summaryMarkdown(records: PlanRecord[]): string {
  const stats = records.map((r) => r.stats ?? planStats(r))
  const days = records.flatMap((r) => r.days)
  const mains = days.map((d) => d.main).filter((x): x is Dish => x !== null)
  const sides = days.map((d) => d.side).filter((x): x is Dish => x !== null)
  const needs = days.filter((d) => d.main?.needs_side)
  const limited = records.filter((r) => maxLimit(r.settings))
  const limitedMains = limited.flatMap((r) => r.days.map((d) => d.main).filter((x): x is Dish => x !== null))
  const hosts: Record<string, number> = {}
  for (const d of [...mains, ...sides]) hosts[d.source_host ?? '?'] = (hosts[d.source_host ?? '?'] ?? 0) + 1
  const mainFreq: Record<string, number> = {}
  for (const m of mains) mainFreq[m.name] = (mainFreq[m.name] ?? 0) + 1
  const sideFreq: Record<string, number> = {}
  for (const s of sides) sideFreq[s.name] = (sideFreq[s.name] ?? 0) + 1
  const proteins: Record<string, number> = {}
  for (const m of mains) proteins[m.main_protein ?? 'unknown'] = (proteins[m.main_protein ?? 'unknown'] ?? 0) + 1
  const dishTypes: Record<string, number> = {}
  for (const m of mains) for (const t of m.dish_type.length ? m.dish_type : ['(none)']) dishTypes[t] = (dishTypes[t] ?? 0) + 1
  const sideTypes: Record<string, number> = {}
  for (const s of sides) for (const t of s.dish_type.length ? s.dish_type : ['(none)']) sideTypes[t] = (sideTypes[t] ?? 0) + 1
  const broken = records.flatMap((r) => violations(r).map((v) => `${r.id}: ${v}`))

  const repeatGroups = new Map<string, PlanRecord[]>()
  for (const r of records.filter((r) => r.group === 'repeat')) {
    const key = r.id.replace(/^\d+-/, '').replace(/-r\d+$/, '')
    repeatGroups.set(key, [...(repeatGroups.get(key) ?? []), r])
  }
  const repeatRows = [...repeatGroups].map(([key, rs]) => {
    const sets = rs.map((r) => new Set(r.days.flatMap((d) => (d.main ? [d.main.id] : []))))
    const pairs: number[] = []
    for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) pairs.push(jaccard(sets[i], sets[j]))
    const all = sets.flatMap((s) => [...s])
    const shared = new Set(all.filter((x, i) => all.indexOf(x) !== i)).size
    return `| ${key} | ${rs.length} | ${avg(pairs)} | ${shared} of ${new Set(all).size} |`
  })

  const top = (o: Record<string, number>, n: number) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n)
  const table = (o: Record<string, number>, n: number, total: number) => top(o, n).map(([k, v]) => `| ${k} | ${v} | ${pct(v, total)} |`).join('\n')

  return `# Plan quality stats

${records.length} plans, ${days.length} dinners, ${mains.length} mains, ${sides.length} sides. Generated ${new Date().toISOString()}.

## Rules (assertions)

${broken.length ? broken.map((b) => `- ${b}`).join('\n') : 'No diet, avoid, include, meal type or duplicate-dish violations.'}

## Per plan

| Measure | Value |
| --- | --- |
| Days without a main | ${stats.reduce((a, s) => a + s.empty_days, 0)} |
| Plans that needed a second pool | ${records.filter((r) => r.retried).length} |
| Same main_protein class repeated, mean per plan | ${avg(stats.map((s) => s.main_protein_repeats))} |
| Plans with a specific protein twice (e.g. kylling) | ${pct(stats.filter((s) => s.protein_repeats.length).length, records.length)} |
| Hero or protein shared by consecutive days, mean per plan | ${avg(stats.map((s) => s.consecutive_shared.length))} |
| Distinct main_protein classes, mean per plan | ${avg(stats.map((s) => s.distinct_main_proteins))} |
| Mains needing a side that got none | ${stats.reduce((a, s) => a + s.needs_side_without_side, 0)} of ${needs.length} |
| Complete mains given a side (Tilbehør: Hver dag) | ${stats.reduce((a, s) => a + s.side_on_complete_main, 0)} |
| Mains lacking something a side covers | ${pct(needs.length, mains.length)} |
| Median total minutes of a main | ${avg(stats.map((s) => s.minutes_median))} |
| Mains over the plan's time limit, total time | ${pct(stats.reduce((a, s) => a + s.over_total_limit, 0), limitedMains.length)} (${stats.reduce((a, s) => a + s.over_total_limit, 0)} of ${limitedMains.length}) |
| Mains over the plan's time limit, working time | ${stats.reduce((a, s) => a + s.over_active_limit, 0)} |
| Mains with pre-prep the day before | ${stats.reduce((a, s) => a + s.pre_prep_days, 0)} |
| Mains with 0 working minutes (pass any limit) | ${mains.filter((m) => m.active_minutes === 0).length} |
| Top source's share of a plan's dishes, mean | ${avg(stats.map((s) => s.top_host_share))} |
| Season ingredients per plan, mean | ${avg(stats.map((s) => s.season_hits))} |
| Same dish_type on most mains of a plan, mean count | ${avg(stats.map((s) => s.dish_type_max))} |
| Plans with one dish_type on 3 or more mains | ${pct(stats.filter((s) => s.dish_type_max >= 3).length, records.length)} |
| Consecutive mains sharing a dish_type, mean per plan | ${avg(stats.map((s) => s.dish_type_consecutive))} |
| Mains with a cuisine tag (proxy, no cuisine field) | ${pct(stats.reduce((a, s) => a + s.cuisine_tagged, 0), mains.length)} |
| Distinct tagged cuisines per plan, mean | ${avg(stats.map((s) => s.cuisines.length))} |
| Sides with meat or fish | ${pct(sides.filter((x) => !x.is_vegetarian).length, sides.length)} |
| Sides with no dish_type (no role data) | ${pct(sides.filter((x) => !x.dish_type.length).length, sides.length)} |
| Mains over 90 min total, no time limit | ${pct(records.filter((r) => !maxLimit(r.settings)).flatMap((r) => r.days).filter((d) => (d.main?.total_minutes ?? 0) > 90).length, records.filter((r) => !maxLimit(r.settings)).flatMap((r) => r.days).length)} |
| Rated dishes picked | ${mains.filter((m) => m.rating !== null).length} |

## Repeated runs, identical settings

| Settings | Runs | Mean Jaccard of main ids, pairwise | Mains seen in more than one run |
| --- | ---: | ---: | ---: |
${repeatRows.join('\n')}

## Main protein class

| main_protein | Mains | Share |
| --- | ---: | ---: |
${table(proteins, 10, mains.length)}

## Main dish_type

| dish_type | Mains | Share |
| --- | ---: | ---: |
${table(dishTypes, 15, mains.length)}

## Side dish_type

| dish_type | Sides | Share |
| --- | ---: | ---: |
${table(sideTypes, 15, sides.length)}

## Sources, all dishes

| Host | Dishes | Share |
| --- | ---: | ---: |
${table(hosts, 15, mains.length + sides.length)}

## Most frequent mains

| Main | Plans |
| --- | ---: |
${top(mainFreq, 15).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

## Most frequent sides

| Side | Plans |
| --- | ---: |
${top(sideFreq, 15).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}
`
}
