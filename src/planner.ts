import { dietDays, fitsDiet, spreadDays, type Diet } from '../supabase/functions/chat/diet'
import type { Pools, Recipe, Settings, Slot } from './types'
import { hiddenParts } from './hidden'
import { fromDayNo } from './dates'
import { totalMinutes } from './recipeText'

function dishDiet(r: Recipe) {
  return { vegan: r.is_vegan, vegetarian: r.is_vegetarian, pescetarian: Boolean(r.is_pescetarian) }
}

const counts = (settings: Settings) => ({ vegDays: settings.vegDays ?? 0, veganDays: settings.veganDays ?? 0, pescDays: settings.pescDays ?? 0 })

/** Diet days are counted per dinner in the plan, so a skipped date never takes a diet day. */
export function planDiets(slots: Slot[], settings: Settings, open?: number): Map<number, Diet> {
  const order = [...slots].sort((a, b) => a.day - b.day)
  const ordinal = new Map(order.map((s, i) => [s.day, i + 1]))
  const kept = order.filter((s) => s.main && s.day !== open).map((s) => ({ day: ordinal.get(s.day)!, dish: dishDiet(s.main!) }))
  const byOrdinal = dietDays(order.length, counts(settings), kept)
  return new Map([...byOrdinal].map(([i, diet]) => [order[i - 1].day, diet]))
}

function slotHeroes(slot: Slot): string[] {
  return [...(slot.main?.heroes ?? []), ...(slot.side?.heroes ?? []), ...(slot.main?.proteins ?? [])]
}

function usedIds(slots: Slot[]): Set<string> {
  const ids = new Set<string>()
  for (const s of slots) {
    if (s.main) ids.add(s.main.id)
    if (s.side) ids.add(s.side.id)
  }
  return ids
}

function overlap(a: string[], b: Set<string>): number {
  let n = 0
  for (const x of a) if (b.has(x)) n++
  return n
}

/** The dinners just before and after, when at most two days away: Wednesday and Friday with Thursday off are still back to back at home. */
export function neighbours(slots: Slot[], day: number): Slot[] {
  let prev: Slot | null = null
  let next: Slot | null = null
  for (const s of slots) {
    if (!s.main || s.day === day) continue
    if (s.day < day && (!prev || s.day > prev.day)) prev = s
    if (s.day > day && (!next || s.day < next.day)) next = s
  }
  return [prev, next].filter((s): s is Slot => s !== null && Math.abs(s.day - day) <= 2)
}

function fitsMain(r: Recipe, day: number, slots: Slot[], diet: Diet | undefined, maxOverlap: number): boolean {
  if (!fitsDiet(dishDiet(r), diet)) return false
  if (usedIds(slots).has(r.id)) return false
  const neighbourProteins = new Set(neighbours(slots, day).flatMap((s) => s.main!.proteins))
  if (overlap(r.proteins, neighbourProteins) > 0) return false
  const others = new Set(slots.filter((s) => s.day !== day).flatMap(slotHeroes))
  return overlap([...r.heroes, ...r.proteins], others) <= maxOverlap
}

function pickFrom(pool: Recipe[], day: number, slots: Slot[], diet: Diet | undefined, skip: Set<string>): Recipe | null {
  for (const maxOverlap of [0, 1, 3]) {
    const hit = pool.find((r) => !skip.has(r.id) && fitsMain(r, day, slots, diet, maxOverlap))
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

function pickMain(pools: Pools, day: number, slots: Slot[], diet: Diet | undefined, skip: Set<string>): Recipe | null {
  return pickFrom(poolFor(pools, diet), day, slots, diet, skip)
}

function sideFits(r: Recipe, main: Recipe, diet: Diet | undefined): boolean {
  if (diet === 'vegan') return r.is_vegan
  if (diet === 'pesc') return r.is_vegetarian || Boolean(r.is_pescetarian)
  return !main.is_vegetarian || r.is_vegetarian
}

function pickSideFrom(sides: Recipe[], day: number, slots: Slot[], main: Recipe, skip: Set<string>, diet?: Diet): Recipe | null {
  const used = usedIds(slots)
  const taken = new Set([...slots.filter((s) => s.day !== day).flatMap(slotHeroes), ...main.heroes])
  const ok = (r: Recipe, maxOverlap: number) =>
    !used.has(r.id) && !skip.has(r.id) && sideFits(r, main, diet) && overlap(r.heroes, taken) <= maxOverlap
  return sides.find((r) => ok(r, 0)) ?? sides.find((r) => ok(r, 1)) ?? null
}

export const wantsSide = (main: Recipe, settings: Settings) => settings.sides === 'always' || main.needs_side

export function pickSide(pools: Pools, day: number, slots: Slot[], main: Recipe, skip: Set<string>, force = false, diet?: Diet): Recipe | null {
  if (!main.needs_side && !force) return null
  return pickSideFrom(pools.sides, day, slots, main, skip, diet)
}

export function uses(r: Recipe | null, ingredient: string): boolean {
  return Boolean(r?.ingredient_names?.includes(ingredient))
}

function slotUses(s: Slot, ingredient: string): boolean {
  return uses(s.main, ingredient) || uses(s.side, ingredient)
}

export function missingIncludes(slots: Slot[], include: string[]): string[] {
  return include.filter((i) => !slots.some((s) => slotUses(s, i)))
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

function dayIds(slots: Slot[], day: number): Set<string> {
  const s = slots.find((x) => x.day === day)
  return new Set([s?.main?.id, s?.side?.id].filter((x): x is string => Boolean(x)))
}

function onlyHere(slots: Slot[], day: number, include: string[]): string[] {
  const here = slots.find((s) => s.day === day)
  if (!here) return []
  return include.filter((i) => slotUses(here, i) && !slots.some((s) => s.day !== day && slotUses(s, i)))
}

function placeIncludes(slots: Slot[], all: Slot[], pools: Pools, settings: Settings, diets: Map<number, Diet>, skip: Set<string>) {
  for (const ingredient of missingIncludes(slots, settings.include ?? [])) {
    const free = slots.filter((s) => !s.locked && !s.main)
    const order = [...free.filter((s) => !diets.has(s.day)), ...free.filter((s) => diets.has(s.day))]
    const pool = mainsWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const slot of order) {
        const main = pickFrom(pool, slot.day, all, diets.get(slot.day), avoid)
        if (main) {
          slot.main = main
          break placing
        }
      }
    }
  }
}

function carriesAlone(slots: Slot[], slot: Slot, part: 'main' | 'side', include: string[]): boolean {
  const other = part === 'main' ? slot.side : slot.main
  return include.some((i) => uses(slot[part], i) && !uses(other, i) && !slots.some((s) => s !== slot && slotUses(s, i)))
}

function placeIncludeSides(slots: Slot[], all: Slot[], pools: Pools, settings: Settings, diets: Map<number, Diet>, skip: Set<string>) {
  const include = settings.include ?? []
  for (const ingredient of missingIncludes(slots, include)) {
    const open = slots.filter((s) => !s.locked && s.main && wantsSide(s.main, settings) && !carriesAlone(slots, s, 'side', include))
    const pool = sidesWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const slot of open) {
        const side = pickSideFrom(pool, slot.day, all.map((s) => (s === slot ? { ...s, side: null } : s)), slot.main!, avoid, diets.get(slot.day))
        if (side) {
          slot.side = side
          break placing
        }
      }
    }
  }
}

export const emptySlot = (day: number): Slot => ({ day, date: fromDayNo(day), main: null, side: null, locked: false })

export function emptySlots(days: number): Slot[] {
  return Array.from({ length: days }, (_, i) => emptySlot(i + 1))
}

/** The plan's dinners on exactly these dates: dinners on other dates go, new dates start empty. */
export function setDates(slots: Slot[], days: number[]): Slot[] {
  const have = new Map(slots.map((s) => [s.day, s]))
  return [...new Set(days)].sort((a, b) => a - b).map((d) => have.get(d) ?? emptySlot(d))
}

export type Repairs = { mains: Set<number>; sides: Set<number> }

/** Days whose dish no longer fits the week after its wishes changed; everything else stays as it is. */
export function settingsRepairs(slots: Slot[], before: Settings, after: Settings, avoidHits: Set<string>): Repairs {
  const sized = [...slots].sort((a, b) => a.day - b.day)
  const mains = new Set<number>()
  const sides = new Set<number>()
  const open = (s: Slot) => !s.locked && Boolean(s.main) && !mains.has(s.day)
  const limit = after.maxMinutes
  const tighter = limit !== null && (before.maxMinutes === null || limit < before.maxMinutes)
  for (const s of sized) {
    if (s.locked || !s.main) continue
    if ((tighter && totalMinutes(s.main) > limit) || avoidHits.has(s.main.id)) mains.add(s.day)
    else if (s.side && avoidHits.has(s.side.id)) sides.add(s.day)
  }

  const wanted = counts(after)
  const diets = planDiets(sized.map((s) => (mains.has(s.day) ? { ...s, main: null } : s)), after)
  const short = wanted.vegDays + wanted.veganDays + wanted.pescDays - diets.size
  if (short > 0) for (const d of spreadDays(sized.filter((s) => open(s) && !diets.has(s.day)).map((s) => s.day), short)) mains.add(d)

  const added = (after.include ?? []).filter((i) => !(before.include ?? []).includes(i))
  const remaining = sized.map((s) => (mains.has(s.day) ? { ...s, main: null, side: null } : s))
  const free = remaining.filter((s) => !s.locked && !s.main).length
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

export const lockedCount = (slots: Slot[]) => slots.filter((s) => s.locked).length

/** `context` holds other plans' dinners around this one: they count for variety and protein spacing but are never changed. */
export function fillPlan(slots: Slot[], pools: Pools, settings: Settings, skip = new Set<string>(), context: Slot[] = []): Slot[] {
  const next: Slot[] = [...slots].sort((a, b) => a.day - b.day).map((s) => (s.locked ? s : { ...s, main: null, side: null }))
  const all = [...next, ...context]
  const diets = planDiets(next, settings)
  placeIncludes(next, all, pools, settings, diets, skip)
  for (const slot of next) {
    if (slot.locked) continue
    const diet = diets.get(slot.day)
    const main = slot.main ?? pickMain(pools, slot.day, all, diet, skip)
    slot.main = main
    slot.side = main ? pickSide(pools, slot.day, all, main, skip, wantsSide(main, settings), diet) : null
  }
  placeIncludeSides(next, all, pools, settings, diets, skip)
  return next
}

export function reshuffleDay(slots: Slot[], day: number, pools: Pools, settings: Settings, seen: Set<string>, context: Slot[] = []): Slot[] {
  const diet = planDiets(slots, settings, day).get(day)
  const lost = onlyHere(slots, day, settings.include ?? [])
  const current = dayIds(slots, day)
  const others = slots.map((s) => (s.day === day ? { ...s, main: null, side: null } : s))
  const all = [...others, ...context]
  const main = keepingIncludes(pools, day, all, diet, seen, current, lost) ?? pickMain(pools, day, all, diet, seen)
  const target = others.find((s) => s.day === day)!
  target.main = main
  target.side = main ? pickSide(pools, day, all, main, seen, wantsSide(main, settings), diet) : null
  return others
}

function keepingIncludes(pools: Pools, day: number, slots: Slot[], diet: Diet | undefined, skip: Set<string>, current: Set<string>, lost: string[]): Recipe | null {
  const covering = (r: Recipe) => lost.filter((i) => uses(r, i)).length
  for (const ingredient of lost) {
    const pool = [...mainsWith(pools, ingredient)].sort((a, b) => covering(b) - covering(a))
    const hit = pickFrom(pool, day, slots, diet, skip) ?? pickFrom(pool, day, slots, diet, current)
    if (hit) return hit
  }
  return null
}

export function reshufflePart(slots: Slot[], day: number, part: 'main' | 'side', pools: Pools, settings: Settings, seen: Set<string>, context: Slot[] = []): Slot[] {
  const current = slots.find((s) => s.day === day)
  if (!current) return slots
  const skip = new Set([...seen, ...[current.main?.id, current.side?.id].filter((x): x is string => Boolean(x))])
  const lost = onlyHere(slots, day, settings.include ?? []).filter((i) => !uses(part === 'side' ? current.main : current.side, i))
  const diet = planDiets(slots, settings, part === 'main' ? day : undefined).get(day)
  if (part === 'side') {
    if (!current.main) return slots
    const others = slots.map((s) => (s.day === day ? { ...s, side: null } : s))
    const all = [...others, ...context]
    const pool = lost.length ? sidesWith(pools, lost[0]) : []
    const keep = pickSideFrom(pool, day, all, current.main, skip, diet) ?? pickSideFrom(pool, day, all, current.main, dayIds(slots, day), diet)
    const side = keep ?? pickSide(pools, day, all, current.main, skip, true, diet)
    return side ? others.map((s) => (s.day === day ? { ...s, side } : s)) : slots
  }
  const others = slots.map((s) => (s.day === day ? { ...s, main: null } : s))
  const all = [...others, ...context]
  const main = keepingIncludes(pools, day, all, diet, skip, dayIds(slots, day), lost) ?? pickMain(pools, day, all, diet, skip)
  if (!main) return slots
  const side = current.side && !sideFits(current.side, main, diet) ? pickSide(pools, day, all, main, skip, true, diet) : current.side
  return others.map((s) => (s.day === day ? { ...s, main, side } : s))
}

export function replaceHidden(slots: Slot[], pools: Pools, settings: Settings, seen: Set<string>, only?: { day: number; part: 'main' | 'side' }, context: Slot[] = []): Slot[] {
  let next = slots
  for (const { day, part } of hiddenParts(slots)) {
    if (only && (only.day !== day || only.part !== part)) continue
    const swapped = reshufflePart(next, day, part, pools, settings, seen, context)
    if (swapped !== next) next = swapped.map((s) => (s.day === day ? { ...s, locked: false } : s))
  }
  return next
}

export function seasonInPlan(slots: Slot[]): string[] {
  const all = new Set<string>()
  for (const s of slots) for (const h of [...(s.main?.season_hits ?? []), ...(s.side?.season_hits ?? [])]) all.add(h)
  return [...all].sort((a, b) => a.localeCompare(b, 'da'))
}
