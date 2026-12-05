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

export function pickMain(pools: Pools, day: number, slots: Slot[], mustVeg: boolean, skip: Set<string>): Recipe | null {
  const pool = mustVeg ? [...pools.veg, ...pools.mains] : pools.mains
  for (const maxOverlap of [0, 1, 3]) {
    const hit = pool.find((r) => !skip.has(r.id) && fitsMain(r, day, slots, mustVeg, maxOverlap))
    if (hit) return hit
  }
  return null
}

export function pickSide(pools: Pools, day: number, slots: Slot[], main: Recipe, skip: Set<string>, force = false): Recipe | null {
  if (!main.needs_side && !force) return null
  const used = usedIds(slots)
  const taken = new Set([...slots.filter((s) => s.day !== day).flatMap(slotHeroes), ...main.heroes])
  const ok = (r: Recipe, maxOverlap: number) =>
    !used.has(r.id) && !skip.has(r.id) && (!main.is_vegetarian || r.is_vegetarian) && overlap(r.heroes, taken) <= maxOverlap
  return pools.sides.find((r) => ok(r, 0)) ?? pools.sides.find((r) => ok(r, 1)) ?? null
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
  for (const slot of next) {
    if (slot.locked) continue
    const main = pickMain(pools, slot.day, next, vegDays.has(slot.day), skip)
    slot.main = main
    slot.side = main ? pickSide(pools, slot.day, next, main, skip) : null
  }
  return next
}

export function reshuffleDay(slots: Slot[], day: number, pools: Pools, settings: Settings, seen: Set<string>): Slot[] {
  const vegDays = vegDayNumbers(settings.days, settings.vegDays)
  const mustVeg = vegDays.has(day)
  const others = slots.map((s) => (s.day === day ? { ...s, main: null, side: null } : s))
  const main = pickMain(pools, day, others, mustVeg, seen)
  const target = others.find((s) => s.day === day)!
  target.main = main
  target.side = main ? pickSide(pools, day, others, main, seen) : null
  return others
}

export function reshufflePart(slots: Slot[], day: number, part: 'main' | 'side', pools: Pools, settings: Settings, seen: Set<string>): Slot[] {
  const current = slots.find((s) => s.day === day)
  if (!current) return slots
  const skip = new Set([...seen, ...[current.main?.id, current.side?.id].filter((x): x is string => Boolean(x))])
  if (part === 'side') {
    if (!current.main) return slots
    const others = slots.map((s) => (s.day === day ? { ...s, side: null } : s))
    const side = pickSide(pools, day, others, current.main, skip, true)
    return side ? others.map((s) => (s.day === day ? { ...s, side } : s)) : slots
  }
  const mustVeg = vegDayNumbers(settings.days, settings.vegDays).has(day)
  const others = slots.map((s) => (s.day === day ? { ...s, main: null } : s))
  const main = pickMain(pools, day, others, mustVeg, skip)
  return main ? others.map((s) => (s.day === day ? { ...s, main } : s)) : slots
}

export function seasonInPlan(slots: Slot[]): string[] {
  const all = new Set<string>()
  for (const s of slots) for (const h of [...(s.main?.season_hits ?? []), ...(s.side?.season_hits ?? [])]) all.add(h)
  return [...all].sort((a, b) => a.localeCompare(b, 'da'))
}
