import { dietDays, dinnerDiet, fitsDiet, sideFits, spreadDays, type Diet } from '../supabase/functions/_shared/diet'
import { DAY_LIMITS, type DayLimit, type Pools, type Recipe, type PlanSettings, type Dinner } from './types'
import { retiredParts } from './retired'
import { listedNames } from './seasonGroups'
import { fromDayNo } from './dates'
import { totalMinutes } from './recipeText'
import { covered, gaps, inSidePool, musts, mustTier, needsSide, proteinLift, sharesFamily, sideSuits, type PairingDim } from '../supabase/functions/_shared/pairing'
import { canServe, fallbackStaple, fitsWanted, hasSideTip, nextStaple, servable, sidePreference, soupTopping, sourceStaple, wantedFits, withStaple, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import { dinnerRecipeIds, fitsTime } from '../supabase/functions/_shared/planning'
import { dinnerKeys, firstByTier, keyIngredients, keyOverlap } from '../supabase/functions/_shared/variety'
import { favouriteCount, favouritesShort } from '../supabase/functions/_shared/favourites'
import { composePlate, type Composed } from '../supabase/functions/_shared/composer'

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

const inTime = (r: Pick<Recipe, 'active_minutes' | 'passive_minutes'>, limit: DayLimit) => fitsTime(r.active_minutes, r.passive_minutes, limit)

export const overTime = (r: Pick<Recipe, 'active_minutes' | 'passive_minutes'>, limit: DayLimit) => !inTime(r, limit)

/** The evening's time limit when its main dish takes longer, else null. A dish with unknown time never counts as over. */
export function overLimit(dinner: Pick<Dinner, 'date' | 'main'>, settings: Pick<PlanSettings, 'limits'>): DayLimit {
  const limit = limitOn(settings, dinner.date)
  return dinner.main && overTime(dinner.main, limit) ? limit : null
}

const counts = (settings: PlanSettings) => ({ vegDays: settings.vegDays ?? 0, veganDays: settings.veganDays ?? 0, pescDays: settings.pescDays ?? 0 })


/** Diet days are counted per dinner in the plan, so a skipped date never takes a diet day. */
export function planDiets(dinners: Dinner[], settings: PlanSettings, open?: number): Map<number, Diet> {
  const order = [...dinners].sort((a, b) => a.day - b.day)
  const ordinal = new Map(order.map((s, i) => [s.day, i + 1]))
  const kept = order.filter((s) => s.main && s.day !== open).map((s) => ({ day: ordinal.get(s.day)!, dish: dinnerDiet(dishDiet(s.main!), s.side ? dishDiet(s.side) : null) }))
  const byOrdinal = dietDays(order.length, counts(settings), kept)
  return new Map([...byOrdinal].map(([i, diet]) => [order[i - 1].day, diet]))
}

function usedIds(dinners: Dinner[]): Set<string> {
  return new Set(dinnerRecipeIds(dinners))
}

function pickFrom(pool: Recipe[], day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, limit: DayLimit): Recipe | null {
  const used = usedIds(dinners)
  return firstByTier(pool.filter((r) => !skip.has(r.id) && !used.has(r.id) && inTime(r, limit) && fitsDiet(dishDiet(r), diet)), day, dinners, diet)
}

function poolFor(pools: Pools, diet: Diet | undefined): Recipe[] {
  const vegan = pools.vegan ?? []
  if (diet === 'vegan') return [...vegan, ...pools.veg, ...pools.mains]
  if (diet === 'veg') return [...pools.veg, ...vegan, ...pools.mains]
  if (diet === 'pesc') return [...(pools.pesc ?? []), ...pools.mains]
  return pools.mains
}

/**
 * A dish cooked recently (`skip`) comes back only when nothing else fits; `keep` is never picked. When nothing fits the
 * evening's time limit, the quickest dish that fits everything else, a recent one last of all.
 */
function pickMain(pools: Pools, day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, limit: DayLimit, keep = new Set<string>()): Recipe | null {
  const pool = poolFor(pools, diet)
  const hit = pickFrom(pool, day, dinners, diet, skip, limit) ?? pickFrom(pool, day, dinners, diet, keep, limit)
  if (hit || limit === null) return hit
  const quickest = [...pool].sort((a, b) => totalMinutes(a) - totalMinutes(b))
  return pickFrom(quickest, day, dinners, diet, skip, null) ?? pickFrom(quickest, day, dinners, diet, keep, null)
}

/** `gap`: only a side covering something the main lacks. `any`: the best fitting side even when it covers nothing. */
type SideMode = 'gap' | 'any'

/**
 * `prefer` ranks sides that match what the source serves the dish with; `only` limits the pick to sides it accepts.
 * `wanted` limits it to the side families a main that wants a side takes, in place of the cuisine, starch and freshness
 * rules; the main's own ingredient family still stays off the side.
 */
type SideRank = { prefer?: (r: Recipe) => number; only?: (got: PairingDim[], preferred: number) => boolean; wanted?: (r: Recipe) => boolean }

/**
 * When the main lacks a must-have, only sides that bring the most important one any fitting side can bring: the
 * missing starch first, else another missing must-have. Among those, beside a main thin on protein the side that adds
 * the most protein (`proteinLift`), then the side the source suggests, then the most
 * must-haves, then something fresh, then the least key-ingredient overlap; ties go to the first in the pool, which
 * arrives in random order. A dish in `skip` comes back only when no other side reaches that level; `keep` is never
 * picked. With no side bringing a must-have, the best by `mode` as below. Every side keeps the pairing rules.
 */
function pickSideFrom(sides: Recipe[], day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet?: Diet, mode: SideMode = 'gap', keep = new Set<string>(), rank: SideRank = {}): Recipe | null {
  const used = usedIds(dinners)
  const taken = new Set([...dinners.filter((s) => s.day !== day).flatMap(dinnerKeys), ...keyIngredients(main)])
  const suits = (r: Recipe) => (rank.wanted ? inSidePool(r) && rank.wanted(r) && (!main.pairing || !r.pairing || !sharesFamily(main.pairing, r.pairing)) : sideSuits(main, r))
  const free = sides.filter((r) => suits(r) && !used.has(r.id) && !keep.has(r.id) && sideFits(dishDiet(main), dishDiet(r), diet))
  const unseen = free.filter((r) => !skip.has(r.id))
  const m = main.pairing
  if (!m) return rank.only ? null : unseen.find((r) => keyOverlap(r, taken) === 0) ?? unseen.find((r) => keyOverlap(r, taken) <= 1) ?? null
  const ranked = free
    .filter((r) => keyOverlap(r, taken) <= 1)
    .map((r) => {
      const got = r.pairing ? covered(m, r.pairing) : []
      const lift = r.pairing ? proteinLift(m, r.pairing) : 0
      return { r, got, tier: mustTier(got), lift, pref: rank.prefer?.(r) ?? 0, n: musts(got).length, fresh: got.includes('friskhed'), o: keyOverlap(r, taken) }
    })
    .filter((x) => !rank.only || rank.only(x.got, x.pref))
    .sort((a, b) => b.tier - a.tier || b.lift - a.lift || b.pref - a.pref || b.n - a.n || Number(b.fresh) - Number(a.fresh) || a.o - b.o)
  const top = ranked[0]?.tier ?? 0
  if (top > 0) {
    const best = ranked.filter((x) => x.tier === top)
    return (best.find((x) => !skip.has(x.r.id)) ?? best[0]).r
  }
  return ranked.find((x) => !skip.has(x.r.id) && (mode === 'any' || x.fresh))?.r ?? null
}

export function pickSide(pools: Pools, day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet?: Diet, mode: SideMode = 'gap', keep?: Set<string>): Recipe | null {
  return pickSideFrom(pools.sides, day, dinners, main, skip, diet, mode, keep)
}

/** What goes with an evening's main: at most one plain staple, a side recipe, and a soup's topping. */
export type Plate = { staple: Staple | null; side: Recipe | null; topping: Staple | null }

const nearStaples = (dinners: Dinner[], day: number) =>
  dinners.filter((s) => Math.abs(s.day - day) === 1 && s.staple).map((s) => s.staple!.id)

/** The main as its side recipe sees it, with the staple on the plate. */
export const withPlateStaple = (main: Recipe, staple: Staple | null | undefined): Recipe =>
  main.pairing && staple ? { ...main, pairing: withStaple(main.pairing, staple) } : main

/**
 * The evening's staple and side recipe. A main that lacks nothing gets nothing, unless the family `asked` for a side
 * with + Tilbehør. Otherwise the source's suggestions come first: its staple for a missing starch (always when asked),
 * and the side recipe that matches its salad or prepared side when that fills a gap. A starch still missing goes to one
 * side recipe that also brings another missing must-have, else to the cuisine's staple, else to a starchy side recipe.
 * A side recipe then fills what is still missing; when asked the evening always gets one, except a soup, which takes
 * the cuisine's bread instead.
 */
export function pickPlate(pools: Pools, day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet: Diet | undefined, keep?: Set<string>, asked = false): Plate {
  const kit = pools.staples
  const m = main.pairing
  if (!kit || !m) return { staple: null, side: asked || needsSide(main) ? pickSideFrom(pools.sides, day, dinners, main, skip, diet, asked ? 'any' : 'gap', keep) : null, topping: null }
  const topping = soupTopping(main, kit, diet)
  const fits = wantedFits(main, kit)
  if (fits.length && gaps(m).length === 0) {
    return { staple: null, side: pickSideFrom(pools.sides, day, dinners, main, skip, diet, 'any', keep, { wanted: (r) => fitsWanted(fits, r) }), topping }
  }
  if (!asked && gaps(m).length === 0) return { staple: null, side: null, topping }
  const prefer = (r: Recipe) => sidePreference(main, r)
  const pick = (staple: Staple | null, mode: SideMode, only?: SideRank['only']) =>
    pickSideFrom(pools.sides, day, dinners, withPlateStaple(main, staple), skip, diet, mode, keep, { prefer, only })

  const src = sourceStaple(main, kit, diet)
  let staple = src && (asked || gaps(m).includes('stivelse')) ? src : null
  let side = hasSideTip(main) ? pick(staple, 'any', (got, preferred) => preferred > 0 && (asked || got.length > 0)) : null
  const open = () => {
    const left = gaps(withStaple(m, staple))
    const got = side?.pairing ? covered(withStaple(m, staple), side.pairing) : []
    return left.filter((d) => !got.includes(d))
  }

  if (!staple && !side && open().includes('stivelse') && musts(open()).length > 1) {
    side = pick(null, 'gap', (got) => got.includes('stivelse') && musts(got).length > 1)
  }
  if (!staple && open().includes('stivelse')) staple = fallbackStaple(main, kit, diet, nearStaples(dinners, day))
  else if (!staple && asked && m.soup && !side) staple = fallbackStaple(main, kit, diet, nearStaples(dinners, day))

  if (!side && asked && !(m.soup && staple)) side = pick(staple, 'any')
  else if (!side && open().length) side = pick(staple, 'gap')
  return { staple, side, topping }
}

/** Byt on the staple: the next in its cycle, or the same dinners when there is no other. */
export function swapStaple(dinners: Dinner[], day: number, pools: Pools, settings: PlanSettings): Dinner[] {
  const current = dinners.find((s) => s.day === day)
  if (!current?.main || !pools.staples) return dinners
  const diet = planDiets(dinners, settings).get(day)
  const next = nextStaple(current.main, current.staple?.id ?? null, pools.staples, diet)
  return next ? dinners.map((s) => (s.day === day ? { ...s, staple: next } : s)) : dinners
}

/**
 * After the household's rules change: an evening ahead whose staple or topping the family can no longer eat gets its
 * stand-in, or loses it. `replate` names the evenings left without a starch, whose plate is picked again.
 */
export function recheckStaples(dinners: Dinner[], kit: StapleKit, settings: PlanSettings, today: string): { dinners: Dinner[]; replate: number[] } {
  const diets = planDiets(dinners, settings)
  const replate: number[] = []
  let changed = false
  const next = dinners.map((dinner) => {
    if (!dinner.main || dinner.date < today) return dinner
    const diet = diets.get(dinner.day)
    const topping = dinner.topping && kit.staples.find((k) => k.id === dinner.topping!.id)
    const s = dinner.topping && !(topping && canServe(topping, diet)) ? { ...dinner, topping: servable(kit, dinner.topping.id, diet) } : dinner
    if (s !== dinner) changed = true
    if (!s.staple || !s.main) return s
    const now = kit.staples.find((k) => k.id === s.staple!.id)
    if (now && canServe(now, diet)) return s
    changed = true
    const stand = servable(kit, s.staple.id, diet)
    if (stand) return { ...s, staple: stand }
    if (s.main.pairing && gaps(s.main.pairing).includes('stivelse') && s.side?.pairing?.stivelse !== 'full') replate.push(s.day)
    return { ...s, staple: null }
  })
  return { dinners: changed ? next : dinners, replate }
}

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

const favouriteSet = (pools: Pools) => new Set(pools.favouriteIds ?? [])

/** Favoritdage: favourites spread over the open evenings, one eaten recently only when no other favourite fits any of them. */
function placeFavourites(dinners: Dinner[], all: Dinner[], pools: Pools, settings: PlanSettings, diets: Map<number, Diet>, skip: Set<string>) {
  let left = favouritesShort(dinners, favouriteSet(pools), settings.favDays ?? 0)
  const pool = pools.favourites ?? []
  if (left <= 0 || !pool.length) return
  const open = dinners.filter((s) => !s.kept && !s.main).map((s) => s.day)
  const spread = spreadDays(open, left)
  const order = [...spread, ...open.filter((d) => !spread.includes(d))]
  for (const avoid of [skip, new Set<string>()]) {
    for (const day of order) {
      const dinner = dinners.find((s) => s.day === day)!
      if (left === 0) return
      if (dinner.main) continue
      const main = pickFrom(pool, day, all, diets.get(day), avoid, limitOn(settings, dinner.date))
      if (main) {
        dinner.main = main
        left--
      }
    }
  }
}

/** Byt on a plan short of its Favoritdage tries another favourite first. */
function favouriteFirst(pools: Pools, day: number, plan: Dinner[], all: Dinner[], settings: PlanSettings, diet: Diet | undefined, skip: Set<string>, current: Set<string>, limit: DayLimit): Recipe | null {
  const pool = pools.favourites ?? []
  if (!pool.length || favouritesShort(plan, favouriteSet(pools), settings.favDays ?? 0) <= 0) return null
  return pickFrom(pool, day, all, diet, skip, limit) ?? pickFrom(pool, day, all, diet, current, limit)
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
    const open = dinners.filter((s) => !s.kept && s.main && needsSide(s.main) && !carriesAlone(dinners, s, 'side', include))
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
export function settingsRepairs(dinners: Dinner[], before: PlanSettings, after: PlanSettings, avoidHits: Set<string>, favourites: ReadonlySet<string> = new Set()): Repairs {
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

  const favNeed = (after.favDays ?? 0) - favouriteCount(sized.filter((s) => !mains.has(s.day)), favourites) - mains.size
  if (favNeed > 0) {
    const free = (diet: boolean) => sized.filter((s) => open(s) && diets.has(s.day) === diet && !favourites.has(s.main!.id)).map((s) => s.day)
    for (const d of [...spreadDays(free(false), favNeed), ...free(true)].slice(0, favNeed)) mains.add(d)
  }

  return { mains, sides }
}

/** A new staple and side on each of these days, e.g. after the side on them became something the family avoids; `fixed` days keep theirs. */
export function addSides(dinners: Dinner[], days: Iterable<number>, pools: Pools, settings: PlanSettings, skip: Set<string>, context: Dinner[] = [], fixed: (day: number) => boolean = () => false): Dinner[] {
  let out = dinners
  for (const day of days) {
    const i = out.findIndex((s) => s.day === day)
    const main = out[i]?.main
    if (!main || fixed(day)) continue
    const others = out.map((s, j) => (j === i ? { ...s, side: null, staple: null, topping: null } : s))
    out = others.map((s, j) => (j === i ? { ...s, ...pickPlate(pools, day, [...others, ...context], main, skip, planDiets(others, settings).get(day)) } : s))
  }
  return out
}

/** `context` holds other plans' dinners around this one: they count for variety and protein spacing but are never changed. */
export function fillPlan(dinners: Dinner[], pools: Pools, settings: PlanSettings, skip = new Set<string>(), context: Dinner[] = []): Dinner[] {
  const next: Dinner[] = [...dinners].sort((a, b) => a.day - b.day).map((s) => (s.kept ? s : { ...s, main: null, side: null, staple: null, topping: null }))
  const all = [...next, ...context]
  const diets = planDiets(next, settings)
  placeIncludes(next, all, pools, settings, diets, skip)
  placeFavourites(next, all, pools, settings, diets, skip)
  for (const dinner of next) {
    if (dinner.kept) continue
    const diet = diets.get(dinner.day)
    const main = dinner.main ?? pickMain(pools, dinner.day, all, diet, skip, limitOn(settings, dinner.date))
    dinner.main = main
    Object.assign(dinner, main ? pickPlate(pools, dinner.day, all, main, skip, diet) : { side: null, staple: null, topping: null })
  }
  placeIncludeSides(next, all, pools, settings, diets, skip)
  return next
}

/** The plan's mains alone, by every rule fillPlan keeps; the plates come from the composer once the mains are known. */
export function fillMains(dinners: Dinner[], pools: Pools, settings: PlanSettings, skip = new Set<string>(), context: Dinner[] = []): Dinner[] {
  const next: Dinner[] = [...dinners].sort((a, b) => a.day - b.day).map((s) => (s.kept ? s : { ...s, main: null, side: null, staple: null, topping: null }))
  const all = [...next, ...context]
  const diets = planDiets(next, settings)
  placeIncludes(next, all, pools, settings, diets, skip)
  placeFavourites(next, all, pools, settings, diets, skip)
  for (const dinner of next) {
    if (dinner.kept || dinner.main) continue
    dinner.main = pickMain(pools, dinner.day, all, diets.get(dinner.day), skip, limitOn(settings, dinner.date))
  }
  return next
}

/** Each open evening's staple, side and topping from the composer's ranking for its main, in date order so each side sees the ones before it. */
export function plateMains(dinners: Dinner[], composed: ReadonlyMap<string, Composed>, pools: Pools, settings: PlanSettings, skip = new Set<string>(), context: Dinner[] = []): Dinner[] {
  const next = dinners.map((s) => ({ ...s }))
  const diets = planDiets(next, settings)
  for (const dinner of next) {
    const c = dinner.main && composed.get(dinner.main.id)
    if (dinner.kept || !dinner.main || !c) continue
    const plate = composePlate(dinner.main, c, pools.staples, { day: dinner.day, dinners: [...next, ...context], skip, diet: diets.get(dinner.day) })
    Object.assign(dinner, { staple: plate.staple, topping: plate.topping, side: plate.side as unknown as Recipe | null })
  }
  return next
}

export function reshuffleDay(dinners: Dinner[], day: number, pools: Pools, settings: PlanSettings, seen: Set<string>, context: Dinner[] = []): Dinner[] {
  const diet = planDiets(dinners, settings, day).get(day)
  const lost = onlyHere(dinners, day, settings.include ?? [])
  const current = dayIds(dinners, day)
  const others = dinners.map((s) => (s.day === day ? { ...s, main: null, side: null, staple: null, topping: null } : s))
  const all = [...others, ...context]
  const limit = limitOn(settings, fromDayNo(day))
  const main = keepingIncludes(pools, day, all, diet, seen, current, lost, limit) ?? favouriteFirst(pools, day, others, all, settings, diet, seen, current, limit) ?? pickMain(pools, day, all, diet, seen, limit, current)
  const target = others.find((s) => s.day === day)!
  target.main = main
  Object.assign(target, main ? pickPlate(pools, day, all, main, seen, diet) : {})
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
  const lost = onlyHere(dinners, day, settings.include ?? []).filter((i) => part === 'main' || !uses(current.main, i))
  const diet = planDiets(part === 'side' ? dinners.map((s) => (s.day === day ? { ...s, side: null } : s)) : dinners, settings, part === 'main' ? day : undefined).get(day)
  if (part === 'side') {
    if (!current.main) return dinners
    const others = dinners.map((s) => (s.day === day ? { ...s, side: null } : s))
    const all = [...others, ...context]
    const pool = lost.length ? sidesWith(pools, lost[0]) : []
    const here = dayIds(dinners, day)
    if (!current.side && !current.staple && pools.staples && !lost.length) {
      const plate = pickPlate(pools, day, all, current.main, skip, diet, here, true)
      return plate.side || plate.staple ? others.map((s) => (s.day === day ? { ...s, ...plate } : s)) : dinners
    }
    const main = withPlateStaple(current.main, current.staple)
    const fits = pools.staples && current.main.pairing && !gaps(current.main.pairing).length ? wantedFits(current.main, pools.staples) : []
    const rank = { prefer: (r: Recipe) => sidePreference(current.main!, r), ...(fits.length ? { wanted: (r: Recipe) => fitsWanted(fits, r) } : {}) }
    const keep = pickSideFrom(pool, day, all, main, skip, diet, 'any', here, rank) ?? pickSideFrom(pool, day, all, main, here, diet, 'any', new Set(), rank)
    const side = keep ?? pickSideFrom(pools.sides, day, all, main, skip, diet, 'any', here, rank)
    return side ? others.map((s) => (s.day === day ? { ...s, side } : s)) : dinners
  }
  const others = dinners.map((s) => (s.day === day ? { ...s, main: null, side: null, staple: null, topping: null } : s))
  const all = [...others, ...context]
  const limit = limitOn(settings, current.date)
  const here = dayIds(dinners, day)
  const main = keepingIncludes(pools, day, all, diet, skip, here, lost, limit) ?? favouriteFirst(pools, day, others, all, settings, diet, skip, here, limit) ?? pickMain(pools, day, all, diet, skip, limit, here)
  if (!main) return dinners
  const plate = pickPlate(pools, day, all, main, seen, diet)
  return others.map((s) => (s.day === day ? { ...s, main, ...plate } : s))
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

/** The plan's season ingredients under the names the season list uses. */
export function seasonInPlan(dinners: Dinner[], under: (name: string) => string | null): string[] {
  const hits = dinners.flatMap((s) => [...(s.main?.season_hits ?? []), ...(s.side?.season_hits ?? [])])
  return listedNames(hits, under).sort((a, b) => a.localeCompare(b, 'da'))
}
