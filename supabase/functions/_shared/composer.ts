import type { Diet } from './diet.ts'
import { fallbackStaple, soupTopping, sourceStaple, type Staple, type StapleKit } from './staples.ts'
import { keyOverlap, type VarietyDinner, dinnerKeys } from './variety.ts'
import type { Pairing } from './pairing.ts'

/** Below this many grams of protein per person a dinner gets a full protein side; up to `PROTEIN_ENOUGH` it gets a tip. */
export const PROTEIN_SIDE_BELOW = 10
export const PROTEIN_ENOUGH = 20

/** What `compose_plates` measured the dinner lacks, per portion. */
export type ComposerNeeds = {
  starch_gap: boolean
  staple: string | null
  starch_open: boolean
  veg_gap: boolean
  fresh_gap: boolean
  protein_need: 'ok' | 'tip' | 'side'
  protein_g: number | null
  dinner_protein: number
  needs_side: boolean
  wants_side: boolean
}

/** One side of the household's whole side pool that passed the pairing guards, best first. */
export type ComposedSide = {
  id: string
  score: number
  protein_g: number
  kcal: number | null
  heroes: string[]
  proteins: string[]
  active_minutes: number
  fills: string[]
}

export type Composed = { main_id: string; needs: ComposerNeeds; sides: ComposedSide[] }

export type ComposedPlate = { staple: Staple | null; side: ComposedSide | null; topping: Staple | null }

type Main = { id: string; pairing?: Pairing | null; dish_type?: string[] | null }

export type PlateContext = {
  day: number
  /** Every dinner of the plan and its neighbours, for variety and staple rotation. */
  dinners: readonly (VarietyDinner & { staple?: { id: string } | null; side?: { id: string } | null; main?: { id: string } | null })[]
  /** Recent dishes: they come back only when nothing else in the ranked list fits. */
  skip: ReadonlySet<string>
  diet: Diet | undefined
  /** The family asked for a side (+ Tilbehør), so the dinner gets one even when it lacks nothing. */
  asked?: boolean
}

/**
 * The evening's plate from the composer's ranking: the staple for a missing starch (the source's, else the cuisine's,
 * turning past a staple served the evening before or after), a soup's topping, and the best-ranked side that is not on
 * the plan already and repeats no key ingredient of the dinners around it; a recent side only when no other is left.
 */
export function composePlate(main: Main, composed: Composed, kit: StapleKit | undefined, ctx: PlateContext): ComposedPlate {
  const { needs, sides } = composed
  const near = ctx.dinners.filter((d) => Math.abs(d.day - ctx.day) === 1 && d.staple).map((d) => d.staple!.id)
  const staple = kit && needs.starch_gap ? sourceStaple(main, kit, ctx.diet) ?? fallbackStaple(main, kit, ctx.diet, near) : null
  const topping = kit ? soupTopping(main, kit, ctx.diet) : null
  if (!needs.needs_side && !ctx.asked) return { staple, side: null, topping }

  const used = new Set(ctx.dinners.flatMap((d) => [d.main?.id, d.side?.id]).filter(Boolean) as string[])
  const taken = new Set(ctx.dinners.filter((d) => d.day !== ctx.day).flatMap(dinnerKeys))
  const free = sides.filter((s) => !used.has(s.id) && s.id !== main.id)
  const side =
    free.find((s) => !ctx.skip.has(s.id) && keyOverlap(s, taken) === 0) ??
    free.find((s) => !ctx.skip.has(s.id) && keyOverlap(s, taken) <= 1) ??
    free.find((s) => keyOverlap(s, taken) <= 1) ??
    null
  return { staple, side, topping }
}
