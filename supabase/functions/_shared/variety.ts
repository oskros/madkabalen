import type { Diet } from './diet.ts'

export type VarietyDish = { heroes?: readonly string[] | null; proteins?: readonly string[] | null; main_protein?: string | null; dish_type?: readonly string[] | null }
/** `day` counts days as `dayNo` does, so neighbouring evenings differ by one. */
export type VarietyDinner = { day: number; main: VarietyDish | null; side: VarietyDish | null }

export const keyIngredients = (r: VarietyDish | null) => [...(r?.heroes ?? []), ...(r?.proteins ?? [])]

export const dinnerKeys = (dinner: VarietyDinner) => [...keyIngredients(dinner.main), ...keyIngredients(dinner.side)]

/** A shared meat or fish weighs more against variety than a shared vegetable: it is what the dinner is. */
export const SHARED_PROTEIN_WEIGHT = 2

/**
 * How much a dish repeats the dinners around it. Each key ingredient counts once, and meat and fish count however
 * common they are, so a second salmon dinner weighs the same as a second cod dinner, and bacon in a side counts too.
 */
export function keyOverlap(r: VarietyDish, others: Set<string>): number {
  const proteins = new Set(r.proteins ?? [])
  let n = 0
  for (const x of new Set(keyIngredients(r))) if (others.has(x)) n += proteins.has(x) ? SHARED_PROTEIN_WEIGHT : 1
  return n
}

/** At most this many mains with the same main protein in any seven days, and never two evenings running. */
export const PROTEIN_PER_WEEK = 2
const WEEK_DAYS = 7

export type ProteinRule = 'week' | 'nextDay' | 'off'

/** Each rung allows a little more repetition; a dish is picked from the first rung anything fits. */
export const TIERS: readonly { overlap: number; protein: ProteinRule }[] = [
  { overlap: 0, protein: 'week' },
  { overlap: 1, protein: 'week' },
  { overlap: 3, protein: 'week' },
  { overlap: 3, protein: 'nextDay' },
  { overlap: 3, protein: 'off' },
]

const proteinOf = (r: VarietyDish) => (r.main_protein && r.main_protein !== 'none' ? r.main_protein : null)

/** A fish evening the household asked for is always fish, so it is never held back by the fish around it. */
export function proteinFits(r: VarietyDish, day: number, dinners: readonly VarietyDinner[], diet: Diet | undefined, rule: ProteinRule): boolean {
  const kind = proteinOf(r)
  if (rule === 'off' || !kind || (diet === 'pesc' && kind === 'fish')) return true
  const days = dinners.filter((s) => s.day !== day && s.main && proteinOf(s.main) === kind).map((s) => s.day)
  if (days.some((d) => Math.abs(d - day) === 1)) return false
  if (rule === 'nextDay') return true
  for (let start = day - WEEK_DAYS + 1; start <= day; start++) {
    if (days.filter((d) => d >= start && d < start + WEEK_DAYS).length >= PROTEIN_PER_WEEK) return false
  }
  return true
}

/** Dish types (`spaced_dish_types`) two mains on evenings running never share, such as two soups. */
export type Spaced = ReadonlySet<string>
const NONE_SPACED: Spaced = new Set()

/** Held back on the same rungs as a protein repeat: only the last rung lets two soups run on evenings next to each other. */
export function formFits(r: VarietyDish, day: number, dinners: readonly VarietyDinner[], spaced: Spaced, rule: ProteinRule): boolean {
  const mine = (r.dish_type ?? []).filter((t) => spaced.has(t))
  if (rule === 'off' || !mine.length) return true
  return !dinners.some((s) => Math.abs(s.day - day) === 1 && s.main?.dish_type?.some((t) => mine.includes(t)))
}

const fits = (r: VarietyDish, day: number, dinners: readonly VarietyDinner[], diet: Diet | undefined, spaced: Spaced, rule: ProteinRule) =>
  proteinFits(r, day, dinners, diet, rule) && formFits(r, day, dinners, spaced, rule)

const othersThan = (day: number, dinners: readonly VarietyDinner[]) => new Set(dinners.filter((s) => s.day !== day).flatMap(dinnerKeys))

/** The first dish in pool order on the best rung of `TIERS` for this evening, as the planner picks a main. */
export function firstByTier<T extends VarietyDish>(open: readonly T[], day: number, dinners: readonly VarietyDinner[], diet: Diet | undefined, spaced = NONE_SPACED): T | null {
  const others = othersThan(day, dinners)
  for (const tier of TIERS) {
    const hit = open.find((r) => keyOverlap(r, others) <= tier.overlap && fits(r, day, dinners, diet, spaced, tier.protein))
    if (hit) return hit
  }
  return null
}

/** The rung of `TIERS` a dish reaches on this evening; `TIERS.length` when it fits none. */
export function tierOf(r: VarietyDish, day: number, dinners: readonly VarietyDinner[], diet: Diet | undefined, spaced = NONE_SPACED): number {
  const overlap = keyOverlap(r, othersThan(day, dinners))
  const i = TIERS.findIndex((tier) => overlap <= tier.overlap && fits(r, day, dinners, diet, spaced, tier.protein))
  return i === -1 ? TIERS.length : i
}
