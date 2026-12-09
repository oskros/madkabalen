import { dietDays, fitsDiet, sideFits, spreadDays, type Diet, type DishDiet } from '../supabase/functions/chat/diet'
import { DAY_LIMITS, type DayLimit, type Pools, type Recipe, type PlanSettings, type Dinner } from './types'
import { retiredParts } from './retired'
import { fromDayNo } from './dates'
import { totalMinutes } from './recipeText'
import { dinnerRecipeIds } from './plans'
import { covered, goesWith, inSidePool, needsSide } from './pairing'

export function dishDiet(r: Pick<Recipe, 'is_vegan' | 'is_vegetarian' | 'is_pescetarian'>) {
  return { vegan: r.is_vegan, vegetarian: r.is_vegetarian, pescetarian: Boolean(r.is_pescetarian) }
}

export const limitOn = (settings: Pick<PlanSettings, 'limits'>, date: string): DayLimit => (settings.limits?.[date] ?? null) as DayLimit

export const nextLimit = (limit: DayLimit): DayLimit => DAY_LIMITS[(DAY_LIMITS.indexOf(limit) + 1) % DAY_LIMITS.length]

export function withLimit(limits: Record<string, number>, date: string, limit: DayLimit): Record<string, number> {
  const { [date]: _old, ...rest } = limits
  return limit === null ? rest : { ...rest, [date]: limit }
}

/** The plan's limits on its own dates only. */
export function limitsFor(dinners: Dinner[], limits: Record<string, number>): Record<string, number> {
  return Object.fromEntries(dinners.filter((s) => limits[s.date]).map((s) => [s.date, limits[s.date]]))
}

const inTime = (r: Recipe, limit: DayLimit) => limit === null || totalMinutes(r) <= limit

const counts = (settings: PlanSettings) => ({ vegDays: settings.vegDays ?? 0, veganDays: settings.veganDays ?? 0, pescDays: settings.pescDays ?? 0 })

/** A dinner keeps a diet only when its side does too: a vegan evening needs a vegan side. */
function dinnerDiet(s: Dinner): DishDiet {
  const main = dishDiet(s.main!)
  if (!s.side) return main
  const side = dishDiet(s.side)
  return { vegan: main.vegan && side.vegan, vegetarian: main.vegetarian && side.vegetarian, pescetarian: main.pescetarian && (side.pescetarian || side.vegetarian) }
}

/** Diet days are counted per dinner in the plan, so a skipped date never takes a diet day. */
export function planDiets(dinners: Dinner[], settings: PlanSettings, open?: number): Map<number, Diet> {
  const order = [...dinners].sort((a, b) => a.day - b.day)
  const ordinal = new Map(order.map((s, i) => [s.day, i + 1]))
  const kept = order.filter((s) => s.main && s.day !== open).map((s) => ({ day: ordinal.get(s.day)!, dish: dinnerDiet(s) }))
  const byOrdinal = dietDays(order.length, counts(settings), kept)
  return new Map([...byOrdinal].map(([i, diet]) => [order[i - 1].day, diet]))
}

function dinnerHeroes(dinner: Dinner): string[] {
  return [...(dinner.main?.heroes ?? []), ...(dinner.side?.heroes ?? []), ...(dinner.main?.proteins ?? [])]
}

function usedIds(dinners: Dinner[]): Set<string> {
  return new Set(dinnerRecipeIds(dinners))
}

function overlap(a: string[], b: Set<string>): number {
  let n = 0
  for (const x of a) if (b.has(x)) n++
  return n
}

/** The dinners just before and after, when at most two days away: Wednesday and Friday with Thursday off are still back to back at home. */
export function neighbours(dinners: Dinner[], day: number): Dinner[] {
  let prev: Dinner | null = null
  let next: Dinner | null = null
  for (const s of dinners) {
    if (!s.main || s.day === day) continue
    if (s.day < day && (!prev || s.day > prev.day)) prev = s
    if (s.day > day && (!next || s.day < next.day)) next = s
  }
  return [prev, next].filter((s): s is Dinner => s !== null && Math.abs(s.day - day) <= 2)
}

function fitsMain(r: Recipe, day: number, dinners: Dinner[], diet: Diet | undefined, maxOverlap: number, limit: DayLimit): boolean {
  if (!inTime(r, limit) || !fitsDiet(dishDiet(r), diet)) return false
  if (usedIds(dinners).has(r.id)) return false
  const neighbourProteins = new Set(neighbours(dinners, day).flatMap((s) => s.main!.proteins))
  if (overlap(r.proteins, neighbourProteins) > 0) return false
  const others = new Set(dinners.filter((s) => s.day !== day).flatMap(dinnerHeroes))
  return overlap([...r.heroes, ...r.proteins], others) <= maxOverlap
}

function pickFrom(pool: Recipe[], day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, limit: DayLimit): Recipe | null {
  for (const maxOverlap of [0, 1, 3]) {
    const hit = pool.find((r) => !skip.has(r.id) && fitsMain(r, day, dinners, diet, maxOverlap, limit))
    if (hit) return hit
  }
  return null
}

function poolFor(pools: Pools, diet: Diet | undefined): Recipe[] {
  const vegan = pools.vegan ?? []
  if (diet === 'vegan') return [...vegan, ...pools.veg, ...pools.mains]
  if (diet === 'veg') return [...pools.veg, ...vegan, ...pools.mains]
  if (diet === 'pesc') return [...(pools.pesc ?? []), ...pools.mains]
  return pools.mains
}

/** When nothing fits the evening's time limit, the quickest dish that fits everything else. */
function pickMain(pools: Pools, day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, limit: DayLimit): Recipe | null {
  const pool = poolFor(pools, diet)
  const hit = pickFrom(pool, day, dinners, diet, skip, limit)
  if (hit || limit === null) return hit
  return pickFrom([...pool].sort((a, b) => totalMinutes(a) - totalMinutes(b)), day, dinners, diet, skip, null)
}

/** `gap`: only a side covering something the main lacks. `any`: the best fitting side even when it covers nothing. */
type SideMode = 'gap' | 'any'

const pairs = (main: Recipe, side: Recipe) => !main.pairing || !side.pairing || goesWith(main.pairing, side.pairing)

/**
 * The side covering most of what the main lacks, a missing starch before anything else; ties go to the first in the
 * pool, which arrives in random order. Every side, also one picked when nothing covers a gap, keeps the pairing rules.
 */
function pickSideFrom(sides: Recipe[], day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet?: Diet, mode: SideMode = 'gap'): Recipe | null {
  const used = usedIds(dinners)
  const taken = new Set([...dinners.filter((s) => s.day !== day).flatMap(dinnerHeroes), ...main.heroes])
  const free = sides.filter((r) => inSidePool(r) && !used.has(r.id) && !skip.has(r.id) && sideFits(dishDiet(main), dishDiet(r), diet) && pairs(main, r))
  const loose = () => free.find((r) => overlap(r.heroes, taken) === 0) ?? free.find((r) => overlap(r.heroes, taken) <= 1) ?? null
  const m = main.pairing
  if (!m) return loose()
  const best = free
    .filter((r) => overlap(r.heroes, taken) <= 1)
    .map((r) => {
      const got = r.pairing ? covered(m, r.pairing) : []
      return { r, starch: Number(got.includes('stivelse')), n: got.length, o: overlap(r.heroes, taken) }
    })
    .filter((x) => mode === 'any' || x.n > 0)
    .sort((a, b) => b.starch - a.starch || b.n - a.n || a.o - b.o)[0]
  return best?.r ?? null
}

export const wantsSide = (main: Recipe, settings: PlanSettings) => settings.sides === 'always' || needsSide(main)

export function pickSide(pools: Pools, day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet?: Diet, mode: SideMode = 'gap'): Recipe | null {
  return pickSideFrom(pools.sides, day, dinners, main, skip, diet, mode)
}

export const sideMode = (settings: PlanSettings): SideMode => (settings.sides === 'always' ? 'any' : 'gap')

export function uses(r: Recipe | null, ingredient: string): boolean {
  return Boolean(r?.ingredient_names?.includes(ingredient))
}

function dinnerUses(s: Dinner, ingredient: string): boolean {
  return uses(s.main, ingredient) || uses(s.side, ingredient)
}

export function missingIncludes(dinners: Dinner[], include: string[]): string[] {
  return include.filter((i) => !dinners.some((s) => dinnerUses(s, i)))
}

function mainsWith(pools: Pools, ingredient: string): Recipe[] {
  const listed = pools.include?.[ingredient]?.mains ?? []
  const ids = new Set(listed.map((r) => r.id))
  const rest = [...(pools.vegan ?? []), ...pools.veg, ...(pools.pesc ?? []), ...pools.mains]
  return [...listed, ...rest.filter((r) => !ids.has(r.id) && uses(r, ingredient))]
}

function sidesWith(pools: Pools, ingredient: string): Recipe[] {
  const listed = pools.include?.[ingredient]?.sides ?? []
  const ids = new Set(listed.map((r) => r.id))
  return [...listed, ...pools.sides.filter((r) => !ids.has(r.id) && uses(r, ingredient))]
}

function dayIds(dinners: Dinner[], day: number): Set<string> {
  const s = dinners.find((x) => x.day === day)
  return new Set(s ? dinnerRecipeIds([s]) : [])
}

function onlyHere(dinners: Dinner[], day: number, include: string[]): string[] {
  const here = dinners.find((s) => s.day === day)
  if (!here) return []
  return include.filter((i) => dinnerUses(here, i) && !dinners.some((s) => s.day !== day && dinnerUses(s, i)))
}

function placeIncludes(dinners: Dinner[], all: Dinner[], pools: Pools, settings: PlanSettings, diets: Map<number, Diet>, skip: Set<string>) {
  for (const ingredient of missingIncludes(dinners, settings.include ?? [])) {
    const free = dinners.filter((s) => !s.kept && !s.main)
    const order = [...free.filter((s) => !diets.has(s.day)), ...free.filter((s) => diets.has(s.day))]
    const pool = mainsWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const dinner of order) {
        const main = pickFrom(pool, dinner.day, all, diets.get(dinner.day), avoid, limitOn(settings, dinner.date))
        if (main) {
          dinner.main = main
          break placing
        }
      }
    }
  }
}

function carriesAlone(dinners: Dinner[], dinner: Dinner, part: 'main' | 'side', include: string[]): boolean {
  const other = part === 'main' ? dinner.side : dinner.main
  return include.some((i) => uses(dinner[part], i) && !uses(other, i) && !dinners.some((s) => s !== dinner && dinnerUses(s, i)))
}

function placeIncludeSides(dinners: Dinner[], all: Dinner[], pools: Pools, settings: PlanSettings, diets: Map<number, Diet>, skip: Set<string>) {
  const include = settings.include ?? []
  for (const ingredient of missingIncludes(dinners, include)) {
    const open = dinners.filter((s) => !s.kept && s.main && wantsSide(s.main, settings) && !carriesAlone(dinners, s, 'side', include))
    const pool = sidesWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const dinner of open) {
        const side = pickSideFrom(pool, dinner.day, all.map((s) => (s === dinner ? { ...s, side: null } : s)), dinner.main!, avoid, diets.get(dinner.day), 'any')
        if (side) {
          dinner.side = side
          break placing
        }
      }
    }
  }
}

export const emptyDinner = (day: number): Dinner => ({ day, date: fromDayNo(day), main: null, side: null, kept: false })

export function emptyDinners(days: number): Dinner[] {
  return Array.from({ length: days }, (_, i) => emptyDinner(i + 1))
}

/** The plan's dinners on exactly these dates: dinners on other dates go, new dates start empty. */
export function setDates(dinners: Dinner[], days: number[]): Dinner[] {
  const have = new Map(dinners.map((s) => [s.day, s]))
  return [...new Set(days)].sort((a, b) => a - b).map((d) => have.get(d) ?? emptyDinner(d))
}

export type Repairs = { mains: Set<number>; sides: Set<number> }

/** Days whose dish no longer fits the plan after its settings changed; everything else stays as it is. */
export function settingsRepairs(dinners: Dinner[], before: PlanSettings, after: PlanSettings, avoidHits: Set<string>): Repairs {
  const sized = [...dinners].sort((a, b) => a.day - b.day)
  const mains = new Set<number>()
  const sides = new Set<number>()
  const open = (s: Dinner) => !s.kept && Boolean(s.main) && !mains.has(s.day)
  const tighter = (s: Dinner) => {
    const limit = limitOn(after, s.date)
    const was = limitOn(before, s.date)
    return limit !== null && (was === null || limit < was)
  }
  for (const s of sized) {
    if (s.kept || !s.main) continue
    if ((tighter(s) && !inTime(s.main, limitOn(after, s.date))) || avoidHits.has(s.main.id)) mains.add(s.day)
    else if (s.side && avoidHits.has(s.side.id)) sides.add(s.day)
  }

  const wanted = counts(after)
  const diets = planDiets(sized.map((s) => (mains.has(s.day) ? { ...s, main: null } : s)), after)
  const short = wanted.vegDays + wanted.veganDays + wanted.pescDays - diets.size
  if (short > 0) for (const d of spreadDays(sized.filter((s) => open(s) && !diets.has(s.day)).map((s) => s.day), short)) mains.add(d)

  const added = (after.include ?? []).filter((i) => !(before.include ?? []).includes(i))
  const remaining = sized.map((s) => (mains.has(s.day) ? { ...s, main: null, side: null } : s))
  const free = remaining.filter((s) => !s.kept && !s.main).length
  const need = missingIncludes(remaining, added).length - free
  if (need > 0) {
    const order = [...sized.filter((s) => open(s) && !diets.has(s.day)), ...sized.filter((s) => open(s) && diets.has(s.day))]
    for (const s of order.slice(0, need)) mains.add(s.day)
  }

  if (after.sides === 'always' && before.sides !== 'always') {
    for (const s of sized) if (open(s) && !s.side) sides.add(s.day)
  }
  return { mains, sides }
}

/** A new side on each of these days by the plan's side setting, e.g. after "Tilbehør: hver dag" is switched on; `fixed` days keep theirs. */
export function addSides(dinners: Dinner[], days: Iterable<number>, pools: Pools, settings: PlanSettings, skip: Set<string>, context: Dinner[] = [], fixed: (day: number) => boolean = () => false): Dinner[] {
  let out = dinners
  for (const day of days) {
    const i = out.findIndex((s) => s.day === day)
    const main = out[i]?.main
    if (!main || fixed(day)) continue
    const others = out.map((s, j) => (j === i ? { ...s, side: null } : s))
    out = others.map((s, j) => (j === i ? { ...s, side: pickSide(pools, day, [...others, ...context], main, skip, planDiets(others, settings).get(day), sideMode(settings)) } : s))
  }
  return out
}

/** `context` holds other plans' dinners around this one: they count for variety and protein spacing but are never changed. */
export function fillPlan(dinners: Dinner[], pools: Pools, settings: PlanSettings, skip = new Set<string>(), context: Dinner[] = []): Dinner[] {
  const next: Dinner[] = [...dinners].sort((a, b) => a.day - b.day).map((s) => (s.kept ? s : { ...s, main: null, side: null }))
  const all = [...next, ...context]
  const diets = planDiets(next, settings)
  placeIncludes(next, all, pools, settings, diets, skip)
  for (const dinner of next) {
    if (dinner.kept) continue
    const diet = diets.get(dinner.day)
    const main = dinner.main ?? pickMain(pools, dinner.day, all, diet, skip, limitOn(settings, dinner.date))
    dinner.main = main
    dinner.side = main && wantsSide(main, settings) ? pickSide(pools, dinner.day, all, main, skip, diet, sideMode(settings)) : null
  }
  placeIncludeSides(next, all, pools, settings, diets, skip)
  return next
}

export function reshuffleDay(dinners: Dinner[], day: number, pools: Pools, settings: PlanSettings, seen: Set<string>, context: Dinner[] = []): Dinner[] {
  const diet = planDiets(dinners, settings, day).get(day)
  const lost = onlyHere(dinners, day, settings.include ?? [])
  const current = dayIds(dinners, day)
  const others = dinners.map((s) => (s.day === day ? { ...s, main: null, side: null } : s))
  const all = [...others, ...context]
  const limit = limitOn(settings, fromDayNo(day))
  const main = keepingIncludes(pools, day, all, diet, seen, current, lost, limit) ?? pickMain(pools, day, all, diet, seen, limit)
  const target = others.find((s) => s.day === day)!
  target.main = main
  target.side = main && wantsSide(main, settings) ? pickSide(pools, day, all, main, seen, diet, sideMode(settings)) : null
  return others
}

function keepingIncludes(pools: Pools, day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, current: Set<string>, lost: string[], limit: DayLimit): Recipe | null {
  const covering = (r: Recipe) => lost.filter((i) => uses(r, i)).length
  for (const ingredient of lost) {
    const pool = [...mainsWith(pools, ingredient)].sort((a, b) => covering(b) - covering(a))
    const hit = pickFrom(pool, day, dinners, diet, skip, limit) ?? pickFrom(pool, day, dinners, diet, current, limit)
    if (hit) return hit
  }
  return null
}

export function reshufflePart(dinners: Dinner[], day: number, part: 'main' | 'side', pools: Pools, settings: PlanSettings, seen: Set<string>, context: Dinner[] = []): Dinner[] {
  const current = dinners.find((s) => s.day === day)
  if (!current) return dinners
  const skip = new Set([...seen, ...dinnerRecipeIds([current])])
  const lost = onlyHere(dinners, day, settings.include ?? []).filter((i) => !uses(part === 'side' ? current.main : current.side, i))
  const diet = planDiets(part === 'side' ? dinners.map((s) => (s.day === day ? { ...s, side: null } : s)) : dinners, settings, part === 'main' ? day : undefined).get(day)
  if (part === 'side') {
    if (!current.main) return dinners
    const others = dinners.map((s) => (s.day === day ? { ...s, side: null } : s))
    const all = [...others, ...context]
    const pool = lost.length ? sidesWith(pools, lost[0]) : []
    const keep = pickSideFrom(pool, day, all, current.main, skip, diet, 'any') ?? pickSideFrom(pool, day, all, current.main, dayIds(dinners, day), diet, 'any')
    const side = keep ?? pickSide(pools, day, all, current.main, skip, diet, 'any')
    return side ? others.map((s) => (s.day === day ? { ...s, side } : s)) : dinners
  }
  const others = dinners.map((s) => (s.day === day ? { ...s, main: null } : s))
  const all = [...others, ...context]
  const limit = limitOn(settings, current.date)
  const main = keepingIncludes(pools, day, all, diet, skip, dayIds(dinners, day), lost, limit) ?? pickMain(pools, day, all, diet, skip, limit)
  if (!main) return dinners
  const fits = (side: Recipe) => sideFits(dishDiet(main), dishDiet(side), diet) && pairs(main, side)
  const side = current.side && !fits(current.side) ? (wantsSide(main, settings) ? pickSide(pools, day, all, main, skip, diet, sideMode(settings)) : null) : current.side
  return others.map((s) => (s.day === day ? { ...s, main, side } : s))
}

export function replaceRetired(dinners: Dinner[], pools: Pools, settings: PlanSettings, seen: Set<string>, only?: { day: number; part: 'main' | 'side' }, context: Dinner[] = []): Dinner[] {
  let next = dinners
  for (const { day, part } of retiredParts(dinners)) {
    if (only && (only.day !== day || only.part !== part)) continue
    const swapped = reshufflePart(next, day, part, pools, settings, seen, context)
    if (swapped !== next) next = swapped.map((s) => (s.day === day ? { ...s, kept: false } : s))
  }
  return next
}

export function seasonInPlan(dinners: Dinner[]): string[] {
  const all = new Set<string>()
  for (const s of dinners) for (const h of [...(s.main?.season_hits ?? []), ...(s.side?.season_hits ?? [])]) all.add(h)
  return [...all].sort((a, b) => a.localeCompare(b, 'da'))
}
