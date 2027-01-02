import { dietDays, dinnerDiet, fitsDiet, spreadDays, type Diet } from '../supabase/functions/_shared/diet'
import { DAY_LIMITS, type DayLimit, type Pools, type Recipe, type PlanSettings, type Dinner } from './types'
import { retiredParts } from './retired'
import { listedNames } from './seasonGroups'
import { fromDayNo } from './dates'
import { totalMinutes } from './recipeText'
import { canServe, isFresh, nextGreen, nextStaple, servable, stapleVariant, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import { dinnerRecipeIds, fitsTime } from '../supabase/functions/_shared/planning'
import { firstByTier, type Spaced } from '../supabase/functions/_shared/variety'
import { favouriteCount, favouritesShort } from '../supabase/functions/_shared/favourites'
import { composeKey, composePlate, type ComposedSide, type PlateContext } from '../supabase/functions/_shared/composer'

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

function pickFrom(spaced: Spaced | undefined, pool: Recipe[], day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, limit: DayLimit): Recipe | null {
  const used = usedIds(dinners)
  return firstByTier(pool.filter((r) => !skip.has(r.id) && !used.has(r.id) && inTime(r, limit) && fitsDiet(dishDiet(r), diet)), day, dinners, diet, spaced)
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
  const hit = pickFrom(pools.spaced, pool, day, dinners, diet, skip, limit) ?? pickFrom(pools.spaced, pool, day, dinners, diet, keep, limit)
  if (hit || limit === null) return hit
  const quickest = [...pool].sort((a, b) => totalMinutes(a) - totalMinutes(b))
  return pickFrom(pools.spaced, quickest, day, dinners, diet, skip, null) ?? pickFrom(pools.spaced, quickest, day, dinners, diet, keep, null)
}

/** What goes with an evening's main: at most one plain staple, a side recipe, and a soup's topping. */
export type Plate = { staple: Staple | null; side: Recipe | null; topping: Staple | null }

const stubs = new WeakSet<Recipe>()

/**
 * A picked side waiting for its card: the composer's own facts, enough for the picks that follow. The composer's
 * `includes` are exactly the wanted ingredients the side uses, all `uses` is asked while sides are placed.
 */
function sideStub(side: ComposedSide): Recipe {
  const stub = { ...side, name: '', ingredient_names: side.includes ?? [] } as unknown as Recipe
  stubs.add(stub)
  return stub
}

export const isSideStub = (r: Recipe | null | undefined) => Boolean(r && (stubs.has(r) || r.name === ''))

const composedFor = (pools: Pools, main: Recipe, diet: Diet | undefined) => pools.composed?.get(composeKey(main.id, diet)) ?? null

/** Whether the composer found the dinner short of something a side brings. */
export const plateNeedsSide = (pools: Pools, main: Recipe, diet: Diet | undefined) => Boolean(composedFor(pools, main, diet)?.needs.needs_side)

/**
 * The evening's staple, side recipe and topping from the composer's ranking for its main (`composePlate`); empty until
 * the main is composed. `keep` is never picked; `asked` gives the evening a side even when it lacks nothing.
 */
export function pickPlate(pools: Pools, day: number, dinners: Dinner[], main: Recipe, skip: Set<string>, diet: Diet | undefined, keep?: Set<string>, asked = false, want?: string, limit: DayLimit = null): Plate {
  const composed = composedFor(pools, main, diet)
  if (!composed) return { staple: null, side: null, topping: null }
  const hasTime = (s: Staple) => fitsTime(main.active_minutes + (s.minutes ?? 0), Math.max(main.passive_minutes ?? 0, s.passive_minutes ?? 0), limit)
  const ctx: PlateContext = { day, dinners, skip, diet, asked, keep, want, hasTime }
  const sides = composed.sides.filter((x) => pools.sideCards?.has(x.id) || pools.uncarded?.has(x.id))
  const plate = composePlate(main, { ...composed, sides }, pools.staples, ctx)
  return { staple: plate.staple, topping: plate.topping, side: plate.side ? pools.sideCards?.get(plate.side.id) ?? sideStub(plate.side) : null }
}

/** Byt on the staple, or on a plain salad or vegetable sticks: the next in its cycle; or the staple's other way of making it; the same dinners when there is none. */
export function swapStaple(dinners: Dinner[], day: number, pools: Pools, settings: PlanSettings, part: 'staple' | 'topping' | 'variant' = 'staple'): Dinner[] {
  const current = dinners.find((s) => s.day === day)
  if (!current?.main || !pools.staples) return dinners
  const diet = planDiets(dinners, settings).get(day)
  if (part === 'topping') {
    const green = isFresh(current.topping) ? nextGreen(current.topping!.id, pools.staples, diet) : null
    return green ? dinners.map((s) => (s.day === day ? { ...s, topping: green } : s)) : dinners
  }
  const next = part === 'variant' ? current.staple && stapleVariant(pools.staples, current.staple, diet)
    : nextStaple(current.main, current.staple?.id ?? null, pools.staples, diet)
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
    if (s.side?.pairing?.stivelse !== 'full') replate.push(s.day)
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
      const main = pickFrom(pools.spaced, pool, day, all, diets.get(day), avoid, limitOn(settings, dinner.date))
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
  return pickFrom(pools.spaced, pool, day, all, diet, skip, limit) ?? pickFrom(pools.spaced, pool, day, all, diet, current, limit)
}

function placeIncludes(dinners: Dinner[], all: Dinner[], pools: Pools, settings: PlanSettings, diets: Map<number, Diet>, skip: Set<string>) {
  for (const ingredient of missingIncludes(dinners, settings.include ?? [])) {
    const free = dinners.filter((s) => !s.kept && !s.main)
    const order = [...free.filter((s) => !diets.has(s.day)), ...free.filter((s) => diets.has(s.day))]
    const pool = mainsWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const dinner of order) {
        const main = pickFrom(pools.spaced, pool, dinner.day, all, diets.get(dinner.day), avoid, limitOn(settings, dinner.date))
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

/** An ingredient the family wants that no main brings goes to the first evening needing a side whose ranking has a side using it. */
function placeIncludeSides(dinners: Dinner[], all: Dinner[], pools: Pools, settings: PlanSettings, diets: Map<number, Diet>, skip: Set<string>) {
  const include = settings.include ?? []
  for (const ingredient of missingIncludes(dinners, include)) {
    const open = dinners.filter((s) => !s.kept && s.main && plateNeedsSide(pools, s.main, diets.get(s.day)) && !carriesAlone(dinners, s, 'side', include))
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const dinner of open) {
        const { side } = pickPlate(pools, dinner.day, all.map((s) => (s === dinner ? { ...s, side: null } : s)), dinner.main!, avoid, diets.get(dinner.day), undefined, true, ingredient)
        if (side) {
          dinner.side = side
          if (isFresh(dinner.topping)) dinner.topping = null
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

/**
 * A new staple, side and topping on each of these days from the composer's ranking, in date order so each side sees the
 * ones before it, then a side for an ingredient the family wants that no dish brings yet; `fixed` days keep theirs.
 */
export function addSides(dinners: Dinner[], days: Iterable<number>, pools: Pools, settings: PlanSettings, skip: Set<string>, context: Dinner[] = [], fixed: (day: number) => boolean = () => false): Dinner[] {
  const redo = new Set([...days].filter((d) => !fixed(d)))
  const out = dinners.map((s) => (redo.has(s.day) && s.main ? { ...s, side: null, staple: null, topping: null } : { ...s }))
  const all = [...out, ...context]
  const diets = planDiets(out, settings)
  for (const dinner of [...out].sort((a, b) => a.day - b.day)) {
    if (redo.has(dinner.day) && dinner.main) Object.assign(dinner, pickPlate(pools, dinner.day, all, dinner.main, skip, diets.get(dinner.day), undefined, false, undefined, limitOn(settings, dinner.date)))
  }
  placeIncludeSides(out.filter((s) => redo.has(s.day)), all, pools, settings, diets, skip)
  return out
}

/**
 * The plan's mains by every rule (wanted ingredients, Favoritdage, diets, time, variety); `context` holds other plans'
 * dinners around this one: they count for variety and protein spacing but are never changed. Plates come after, from
 * `addSides`, once the composer has ranked the mains' sides.
 */
export function fillPlan(dinners: Dinner[], pools: Pools, settings: PlanSettings, skip = new Set<string>(), context: Dinner[] = []): Dinner[] {
  const next: Dinner[] = [...dinners].sort((a, b) => a.day - b.day).map((s) => (s.kept ? s : { ...s, main: null, side: null, staple: null, topping: null }))
  const all = [...next, ...context]
  const diets = planDiets(next, settings)
  placeIncludes(next, all, pools, settings, diets, skip)
  placeFavourites(next, all, pools, settings, diets, skip)
  for (const dinner of next) {
    if (dinner.kept || dinner.main) continue
    dinner.main = pickMain(pools, dinner.day, all, diets.get(dinner.day), skip, limitOn(settings, dinner.date))
  }
  return addSides(next, next.filter((s) => !s.kept).map((s) => s.day), pools, settings, skip, context)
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
  Object.assign(target, main ? pickPlate(pools, day, all, main, seen, diet, undefined, false, undefined, limit) : {})
  return others
}

function keepingIncludes(pools: Pools, day: number, dinners: Dinner[], diet: Diet | undefined, skip: Set<string>, current: Set<string>, lost: string[], limit: DayLimit): Recipe | null {
  const covering = (r: Recipe) => lost.filter((i) => uses(r, i)).length
  for (const ingredient of lost) {
    const pool = [...mainsWith(pools, ingredient)].sort((a, b) => covering(b) - covering(a))
    const hit = pickFrom(pools.spaced, pool, day, dinners, diet, skip, limit) ?? pickFrom(pools.spaced, pool, day, dinners, diet, current, limit)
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
    const here = dayIds(dinners, day)
    const pick = (avoid: Set<string>, want?: string) => pickPlate(pools, day, all, current.main!, avoid, diet, here, true, want, limitOn(settings, current.date))
    const plate = (lost.length ? pick(skip, lost[0]).side && pick(skip, lost[0]) : null) ?? pick(skip)
    if (!plate.side && !(plate.staple && !current.staple)) return dinners
    const fresh = !current.side && !current.staple
    const greenGoes = plate.side && isFresh(current.topping)
    return others.map((s) => (s.day === day ? { ...s, side: plate.side ?? s.side, ...(fresh ? { staple: plate.staple, topping: plate.topping ?? s.topping } : {}), ...(greenGoes ? { topping: null } : {}) } : s))
  }
  const others = dinners.map((s) => (s.day === day ? { ...s, main: null, side: null, staple: null, topping: null } : s))
  const all = [...others, ...context]
  const limit = limitOn(settings, current.date)
  const here = dayIds(dinners, day)
  const main = keepingIncludes(pools, day, all, diet, skip, here, lost, limit) ?? favouriteFirst(pools, day, others, all, settings, diet, skip, here, limit) ?? pickMain(pools, day, all, diet, skip, limit, here)
  if (!main) return dinners
  const plate = pickPlate(pools, day, all, main, seen, diet, undefined, false, undefined, limit)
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
