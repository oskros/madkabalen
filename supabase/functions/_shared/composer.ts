import type { Diet } from './diet.ts'
import { fallbackStaple, pickGreen, soupTopping, sourceStaple, type HasTime, type Staple, type StapleKit } from './staples.ts'
import { keyOverlap, type VarietyDinner, dinnerKeys } from './variety.ts'
import type { Pairing } from './pairing.ts'

/** A side dish cooks while the main does, so it may take as long as a quick main; compose_plates holds the same number. */
export const SIDE_MAX_MINUTES = 45

/** What compose_plates refuses; the database holds the same numbers. */
export const COMPOSE_LIMITS = { mains: 50, sides: 20, include: 20, avoid: 20, only: 300 } as const
/** How many ranked sides each main brings back for a plan; Byt on a side asks for the most. */
export const COMPOSE_SIDES = 10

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
  /** A whole meal that lacks only freshness, or a stew whose staple brings the starch: a plain salad or vegetable sticks instead of a side recipe. */
  fresh_staple?: boolean
  /** The green staples the composer offers that dinner, best first. */
  greens?: string[] | null
  /** A sandwich, wrap or bowl, or a whole meal served with its own side: nothing is added for freshness. */
  full_plate?: boolean
}

/** One side of the household's whole side pool that passed the pairing guards, best first. */
export type ComposedSide = {
  id: string
  score: number
  protein_g: number
  heroes: string[]
  proteins: string[]
  active_minutes: number
  fills: string[]
  /** The ingredients the family wants in the plan that this side uses. */
  includes?: string[]
}

export type Composed = { main_id: string; needs: ComposerNeeds; sides: ComposedSide[] }

export type ComposedPlate = { staple: Staple | null; side: ComposedSide | null; topping: Staple | null }

type Main = { id: string; pairing?: Pairing | null; dish_type?: string[] | null }

/** A main is composed for the evening's diet: a vegan evening ranks only vegan sides. */
export const composeKey = (mainId: string, diet: Diet | undefined) => `${mainId}|${diet ?? ''}`

export type ComposeQuery = {
  mains: { id: string; diet?: Diet }[]
  month: number
  avoid?: string[]
  include?: string[]
  /** A new seed draws a new order among the best sides; the same seed repeats it. */
  seed: string
  limit?: number
  /** Rank only these sides, as for the sides a search found. */
  only?: string[]
}

/** The compose_plates arguments, the same for the planner and for Sous. */
export function composeArgs(q: ComposeQuery) {
  const mains = q.mains.slice(0, COMPOSE_LIMITS.mains)
  return {
    p_mains: mains.map((m) => m.id),
    p_diets: mains.map((m) => m.diet ?? ''),
    p_month: q.month,
    p_avoid: q.avoid?.length ? q.avoid.slice(0, COMPOSE_LIMITS.avoid) : null,
    p_seed: q.seed,
    p_limit: Math.min(q.limit ?? COMPOSE_SIDES, COMPOSE_LIMITS.sides),
    p_include: q.include?.length ? q.include.slice(0, COMPOSE_LIMITS.include) : null,
    ...(q.only ? { p_sides: q.only.slice(0, COMPOSE_LIMITS.only) } : {}),
  }
}

export type PlateContext = {
  day: number
  /** Every dinner of the plan and its neighbours, for variety and staple rotation. */
  dinners: readonly (VarietyDinner & { staple?: { id: string } | null; topping?: { id: string } | null; side?: { id: string } | null; main?: { id: string } | null })[]
  /** Recent dishes: they come back only when nothing else in the ranked list fits. */
  skip: ReadonlySet<string>
  diet: Diet | undefined
  /** The family asked for a side (+ Tilbehør or Byt), so the dinner gets one even when it lacks nothing. */
  asked?: boolean
  /** Never picked, such as the side Byt swaps away. */
  keep?: ReadonlySet<string>
  /** An ingredient the family wants in the plan: only sides using it. */
  want?: string
  /** Whether the evening has time for a staple made at home; none makes no staple at home. */
  hasTime?: HasTime
}

/** The best-ranked side not on the plan already that repeats no key ingredient of the dinners around it; a recent side only when no other is left. */
export function pickComposedSide<S extends ComposedSide>(main: Main, sides: readonly S[], ctx: PlateContext): S | null {
  const used = new Set(ctx.dinners.flatMap((d) => [d.main?.id, d.side?.id]).filter(Boolean) as string[])
  const taken = new Set(ctx.dinners.filter((d) => d.day !== ctx.day).flatMap(dinnerKeys))
  const free = sides.filter((s) => !used.has(s.id) && s.id !== main.id && !ctx.keep?.has(s.id) && (!ctx.want || s.includes?.includes(ctx.want)))
  return (
    free.find((s) => !ctx.skip.has(s.id) && keyOverlap(s, taken) === 0) ??
    free.find((s) => !ctx.skip.has(s.id) && keyOverlap(s, taken) <= 1) ??
    free.find((s) => keyOverlap(s, taken) <= 1) ??
    null
  )
}

/**
 * The evening's plate from the composer's ranking: the staple for a missing starch (the source's, else the cuisine's,
 * turning past a staple served the evening before or after), a soup's topping, and the side `pickComposedSide` finds
 * when the dinner needs one, no staple filled its missing starch, or the family asked. A soup the family asks a side
 * for takes the cuisine's bread when it has one. A whole meal that lacks only freshness, or a stew whose staple brings
 * the starch, takes a plain salad or vegetable sticks as its `topping`, while the plan has room for one.
 */
export function composePlate(main: Main, composed: Composed, kit: StapleKit | undefined, ctx: PlateContext): ComposedPlate {
  const { needs, sides } = composed
  const near = ctx.dinners.filter((d) => Math.abs(d.day - ctx.day) === 1 && d.staple).map((d) => d.staple!.id)
  const staple = kit && needs.starch_gap ? sourceStaple(main, kit, ctx.diet, ctx.hasTime) ?? fallbackStaple(main, kit, ctx.diet, near, ctx.hasTime) : null
  const topping = kit ? soupTopping(main, kit, ctx.diet) : null
  if (ctx.asked && main.pairing?.soup && !staple && kit) {
    const bread = fallbackStaple(main, kit, ctx.diet, near)
    if (bread) return { staple: bread, side: null, topping }
  }
  if (needs.fresh_staple && needs.greens?.length && !ctx.asked && kit && !topping) {
    const others = ctx.dinners.filter((d) => d.day !== ctx.day)
    const used = others.flatMap((d) => [d.staple?.id, d.topping?.id]).filter(Boolean) as string[]
    const nearGreens = others.filter((d) => Math.abs(d.day - ctx.day) === 1).flatMap((d) => [d.staple?.id, d.topping?.id]).filter(Boolean) as string[]
    const green = pickGreen(kit, ctx.diet, needs.greens, used, nearGreens)
    if (green) return { staple, side: null, topping: green }
  }
  const starchOpen = needs.starch_gap && !staple
  if (!needs.needs_side && !starchOpen && !ctx.asked) return { staple, side: null, topping }
  return { staple, side: pickComposedSide(main, sides, ctx), topping }
}
