import type { Pools, Recipe, Settings, Slot } from './types'

export function vegDayNumbers(days: number, vegDays: number): Set<number> {
  const n = Math.min(vegDays, days)
  const out = new Set<number>()
  for (let i = 0; i < n; i++) out.add(Math.round(((i + 1) * (days + 1)) / (n + 1)))
  return out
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

function fitsMain(r: Recipe, day: number, slots: Slot[], mustVeg: boolean, maxOverlap: number): boolean {
  if (mustVeg && !r.is_vegetarian) return false
  if (usedIds(slots).has(r.id)) return false
  const neighbours = slots.filter((s) => Math.abs(s.day - day) === 1 && s.main)
  const neighbourProteins = new Set(neighbours.flatMap((s) => s.main!.proteins))
  if (overlap(r.proteins, neighbourProteins) > 0) return false
  const others = new Set(slots.filter((s) => s.day !== day).flatMap(slotHeroes))
  return overlap([...r.heroes, ...r.proteins], others) <= maxOverlap
}

function pickFrom(pool: Recipe[], day: number, slots: Slot[], mustVeg: boolean, skip: Set<string>): Recipe | null {
  for (const maxOverlap of [0, 1, 3]) {
    const hit = pool.find((r) => !skip.has(r.id) && fitsMain(r, day, slots, mustVeg, maxOverlap))
    if (hit) return hit
  }
  return null
}

export function pickMain(pools: Pools, day: number, slots: Slot[], mustVeg: boolean, skip: Set<string>): Recipe | null {
  return pickFrom(mustVeg ? [...pools.veg, ...pools.mains] : pools.mains, day, slots, mustVeg, skip)
}

function pickSideFrom(sides: Recipe[], day: number, slots: Slot[], main: Recipe, skip: Set<string>): Recipe | null {
  const used = usedIds(slots)
  const taken = new Set([...slots.filter((s) => s.day !== day).flatMap(slotHeroes), ...main.heroes])
  const ok = (r: Recipe, maxOverlap: number) =>
    !used.has(r.id) && !skip.has(r.id) && (!main.is_vegetarian || r.is_vegetarian) && overlap(r.heroes, taken) <= maxOverlap
  return sides.find((r) => ok(r, 0)) ?? sides.find((r) => ok(r, 1)) ?? null
}

export function pickSide(pools: Pools, day: number, slots: Slot[], main: Recipe, skip: Set<string>, force = false): Recipe | null {
  if (!main.needs_side && !force) return null
  return pickSideFrom(pools.sides, day, slots, main, skip)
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
  return [...listed, ...[...pools.veg, ...pools.mains].filter((r) => !ids.has(r.id) && uses(r, ingredient))]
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

function placeIncludes(slots: Slot[], pools: Pools, settings: Settings, skip: Set<string>) {
  const vegDays = vegDayNumbers(settings.days, settings.vegDays)
  for (const ingredient of missingIncludes(slots, settings.include ?? [])) {
    const free = slots.filter((s) => !s.locked && !s.main)
    const order = [...free.filter((s) => !vegDays.has(s.day)), ...free.filter((s) => vegDays.has(s.day))]
    const pool = mainsWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const slot of order) {
        const main = pickFrom(pool, slot.day, slots, vegDays.has(slot.day), avoid)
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

function placeIncludeSides(slots: Slot[], pools: Pools, settings: Settings, skip: Set<string>) {
  const include = settings.include ?? []
  for (const ingredient of missingIncludes(slots, include)) {
    const open = slots.filter((s) => !s.locked && s.main?.needs_side && !carriesAlone(slots, s, 'side', include))
    const pool = sidesWith(pools, ingredient)
    placing: for (const avoid of [skip, new Set<string>()]) {
      for (const slot of open) {
        const side = pickSideFrom(pool, slot.day, slots.map((s) => (s === slot ? { ...s, side: null } : s)), slot.main!, avoid)
        if (side) {
          slot.side = side
          break placing
        }
      }
    }
  }
}

export function emptySlots(days: number): Slot[] {
  return Array.from({ length: days }, (_, i) => ({ day: i + 1, main: null, side: null, locked: false }))
}

export function resize(slots: Slot[], days: number): Slot[] {
  const kept = slots.filter((s) => s.day <= days)
  for (let d = kept.length + 1; d <= days; d++) kept.push({ day: d, main: null, side: null, locked: false })
  return kept
}

export function fillPlan(slots: Slot[], pools: Pools, settings: Settings, skip = new Set<string>()): Slot[] {
  const vegDays = vegDayNumbers(settings.days, settings.vegDays)
  const next: Slot[] = resize(slots, settings.days).map((s) => (s.locked ? s : { ...s, main: null, side: null }))
  placeIncludes(next, pools, settings, skip)
  for (const slot of next) {
    if (slot.locked) continue
    const main = slot.main ?? pickMain(pools, slot.day, next, vegDays.has(slot.day), skip)
    slot.main = main
    slot.side = main ? pickSide(pools, slot.day, next, main, skip) : null
  }
  placeIncludeSides(next, pools, settings, skip)
  return next
}

export function reshuffleDay(slots: Slot[], day: number, pools: Pools, settings: Settings, seen: Set<string>): Slot[] {
  const vegDays = vegDayNumbers(settings.days, settings.vegDays)
  const mustVeg = vegDays.has(day)
  const lost = onlyHere(slots, day, settings.include ?? [])
  const current = dayIds(slots, day)
  const others = slots.map((s) => (s.day === day ? { ...s, main: null, side: null } : s))
  const main = keepingIncludes(pools, day, others, mustVeg, seen, current, lost) ?? pickMain(pools, day, others, mustVeg, seen)
  const target = others.find((s) => s.day === day)!
  target.main = main
  target.side = main ? pickSide(pools, day, others, main, seen) : null
  return others
}

function keepingIncludes(pools: Pools, day: number, slots: Slot[], mustVeg: boolean, skip: Set<string>, current: Set<string>, lost: string[]): Recipe | null {
  const covering = (r: Recipe) => lost.filter((i) => uses(r, i)).length
  for (const ingredient of lost) {
    const pool = [...mainsWith(pools, ingredient)].sort((a, b) => covering(b) - covering(a))
    const hit = pickFrom(pool, day, slots, mustVeg, skip) ?? pickFrom(pool, day, slots, mustVeg, current)
    if (hit) return hit
  }
  return null
}

export function reshufflePart(slots: Slot[], day: number, part: 'main' | 'side', pools: Pools, settings: Settings, seen: Set<string>): Slot[] {
  const current = slots.find((s) => s.day === day)
  if (!current) return slots
  const skip = new Set([...seen, ...[current.main?.id, current.side?.id].filter((x): x is string => Boolean(x))])
  const lost = onlyHere(slots, day, settings.include ?? []).filter((i) => !uses(part === 'side' ? current.main : current.side, i))
  if (part === 'side') {
    if (!current.main) return slots
    const others = slots.map((s) => (s.day === day ? { ...s, side: null } : s))
    const pool = lost.length ? sidesWith(pools, lost[0]) : []
    const keep = pickSideFrom(pool, day, others, current.main, skip) ?? pickSideFrom(pool, day, others, current.main, dayIds(slots, day))
    const side = keep ?? pickSide(pools, day, others, current.main, skip, true)
    return side ? others.map((s) => (s.day === day ? { ...s, side } : s)) : slots
  }
  const mustVeg = vegDayNumbers(settings.days, settings.vegDays).has(day)
  const others = slots.map((s) => (s.day === day ? { ...s, main: null } : s))
  const main = keepingIncludes(pools, day, others, mustVeg, skip, dayIds(slots, day), lost) ?? pickMain(pools, day, others, mustVeg, skip)
  return main ? others.map((s) => (s.day === day ? { ...s, main } : s)) : slots
}

export function seasonInPlan(slots: Slot[]): string[] {
  const all = new Set<string>()
  for (const s of slots) for (const h of [...(s.main?.season_hits ?? []), ...(s.side?.season_hits ?? [])]) all.add(h)
  return [...all].sort((a, b) => a.localeCompare(b, 'da'))
}
