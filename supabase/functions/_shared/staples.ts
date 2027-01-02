import { fitsDiet, type Diet, type DishDiet } from './diet.ts'
import type { Pairing, ServedTip, StarchKind } from './pairing.ts'

export type StapleKind = 'ris' | 'kartofler' | 'brød' | 'pasta' | 'nudler' | 'bulgur' | 'couscous' | 'quinoa' | 'topping' | 'grønt'

/**
 * A plain single-ingredient starch a dinner can carry next to its side recipe ("+ ris"), as household_staples() gives
 * it: `allowed` is false when the household's diet, allergies or avoided ingredients rule out its ingredient, and
 * `alternatives` stand in for it then, in order.
 */
export type Staple = {
  id: string
  name: string
  kind: StapleKind
  /** Null on a topping or a grønt staple, which bring no starch. */
  starch_kind: Exclude<StarchKind, 'other' | 'none'> | null
  ingredient: string
  per_person: number
  unit: 'g' | 'stk'
  note: string
  sort: number
  alternatives: string[]
  is_vegetarian: boolean
  is_vegan: boolean
  /** Meat and fish groups of its ingredient, for the plate's badge. */
  protein_groups?: ('pork' | 'red_meat' | 'poultry' | 'fish')[]
  allowed: boolean
  /** The staple written out as a recipe for one person, opened like any other recipe. */
  recipe_id?: string | null
  /** The staple this is another way of making, as sprøde ovnfritter is of ovnkartofler; never ranked for a cuisine itself. */
  variant_of?: string | null
  /** Its label on the recipe sheet's tab row, beside Ret and Tilbehør ("Salat"). */
  short_name?: string | null
  /** What goes into it for one person; null for a staple of its ingredient alone, as rice or bread. */
  parts?: StaplePart[] | null
  /**
   * A homemade way of making the staple it is a variant of, on a ladder above the bought staple (tier 0) that Byt til
   * climbs: pandebrød, then gærhævede fladbrød. Null on a variant that is only swapped to, as sprøde ovnfritter.
   */
  tier?: number | null
  /** A tier the evening takes by itself when it has time for it, the highest such; the others only by hand. */
  prefer_when_time?: boolean
  /** Working time of its recipe. */
  minutes?: number | null
  /** Waiting time of its recipe, as a dough rising. */
  passive_minutes?: number | null
  /** What one and several of a staple counted in stk are called on the plan ("pandebrød"); null says stk. */
  piece_one?: string | null
  piece_many?: string | null
}

/**
 * A vegetable counted in pieces: what one weighs, the step its count is rounded to (½, 1 or 5), whether to the nearest
 * step or up to the next, and its singular and plural.
 */
export type Piece = { g: number; step: number; round: 'nearest' | 'up'; one: string; many: string }

/** One ingredient of a staple for one person, with its kcal per person; null kcal when the ingredient has no nutrition. */
export type StaplePart = { ingredient: string; grams: number; kcal: number | null; piece: Piece | null }

/** The pieces `grams` come to, in steps to the nearest or up to the next, at least one step. */
export function pieceCount(grams: number, p: Piece): number {
  const steps = grams / p.g / p.step
  return Math.max(p.step, (p.round === 'up' ? Math.ceil(steps - 1e-9) : Math.round(steps + 1e-9)) * p.step)
}

/** What a part weighs for `servings`: its rounded pieces when it is counted in them. */
export const partGrams = (part: StaplePart, servings: number) =>
  part.piece ? pieceCount(part.grams * servings, part.piece) * part.piece.g : part.grams * servings

/** kcal per person for `servings`, counting the rounded pieces; null for a staple without pieces or with a part without kcal. */
export function stapleKcalAt(s: Pick<Staple, 'parts'>, servings: number): number | null {
  const parts = s.parts ?? []
  if (!parts.some((p) => p.piece) || parts.some((p) => p.kcal == null) || servings <= 0) return null
  return parts.reduce((sum, p) => sum + (p.kcal! * partGrams(p, servings)) / (p.grams * servings), 0)
}

/** A cuisine's staples, best first; soup rows rank the bread a soup takes. */
export type StapleRank = { cuisine: string; staple_id: string; rank: number; soup: boolean }

/** A cuisine's soup toppings, best first. */
export type ToppingRank = { cuisine: string; staple_id: string; rank: number }

export type StapleKit = { staples: Staple[]; ranks: StapleRank[]; toppings?: ToppingRank[] }

type Main = { pairing?: Pairing | null; dish_type?: string[] | null }

export const stapleDiet = (s: Pick<Staple, 'is_vegetarian' | 'is_vegan'>): DishDiet => ({ vegan: s.is_vegan, vegetarian: s.is_vegetarian, pescetarian: s.is_vegetarian })

const byId = (kit: StapleKit, id: string) => kit.staples.find((s) => s.id === id) ?? null

/** The household may eat it, and it keeps the evening's diet: naan is not vegan. */
export const canServe = (s: Staple, diet: Diet | undefined) => s.allowed && fitsDiet(stapleDiet(s), diet)

/** Whether the evening has time to make a staple at home. */
export type HasTime = (s: Staple) => boolean

/** The staple's homemade tiers the evening may take by itself, best first. */
const tiersOf = (kit: StapleKit, id: string) =>
  kit.staples.filter((v) => v.variant_of === id && v.tier != null && v.prefer_when_time).sort((a, b) => b.tier! - a.tier!)

/**
 * The staple's highest homemade tier the evening takes by itself, has time for and can have, else the staple itself
 * when the evening can have it, else the first of its stand-ins that it can, else none.
 */
export function servable(kit: StapleKit, id: string, diet: Diet | undefined, hasTime?: HasTime): Staple | null {
  const home = hasTime && tiersOf(kit, id).find((v) => canServe(v, diet) && hasTime(v))
  if (home) return home
  const s = byId(kit, id)
  if (!s) return null
  if (canServe(s, diet)) return s
  for (const alt of s.alternatives) {
    const a = byId(kit, alt)
    if (a && canServe(a, diet)) return a
  }
  return null
}

const tipsOf = (main: Main): ServedTip[] => main.pairing?.served_with ?? []

/** The first staple the source serves the dish with, as the evening can have it. */
export function sourceStaple(main: Main, kit: StapleKit, diet: Diet | undefined, hasTime?: HasTime): Staple | null {
  const tip = tipsOf(main).find((t) => t.staple)
  return tip ? servable(kit, tip.staple!, diet, hasTime) : null
}

/**
 * The staples the main's cuisine serves, best first. A soup takes bread from the soup ranking; a soup without starch
 * from a cuisine that serves no bread with soup takes the cuisine's usual staple, as tom kha takes rice.
 */
export function cuisineStaples(main: Main, kit: StapleKit): string[] {
  const p = main.pairing
  if (!p) return []
  const ranked = (soup: boolean) => kit.ranks.filter((r) => r.cuisine === p.cuisine && r.soup === soup).sort((a, b) => a.rank - b.rank).map((r) => r.staple_id)
  if (!p.soup) return ranked(false)
  const bread = ranked(true)
  return bread.length || p.stivelse !== 'none' ? bread : ranked(false)
}

/**
 * The cuisine's staple for an open starch gap, skipping one served the evening before or after while another is
 * ranked. When the evening cannot have it, only its stand-ins replace it; otherwise the gap goes to a starchy side
 * recipe, so a family avoiding potatoes is not handed rice for a Danish dinner.
 */
export function fallbackStaple(main: Main, kit: StapleKit, diet: Diet | undefined, near: readonly string[] = [], hasTime?: HasTime): Staple | null {
  const ranked = cuisineStaples(main, kit)
  const pick = ranked.find((id) => !near.includes(id)) ?? ranked[0]
  return pick ? servable(kit, pick, diet, hasTime) : null
}

/** A plain salad or vegetable sticks: the light side of a whole meal, or of a stew whose staple brings the starch. Kept as the plate's `topping`. */
export const isFresh = (s: Pick<Staple, 'kind'> | null | undefined) => s?.kind === 'grønt'

/** How often one green staple may come in a plan before a side recipe takes its place. */
export const GREEN_PER_PLAN = 2

/** The staple a stand-in stands in for, as agave salad for the salad with honey; the staple itself when it stands in for none. */
const baseOf = (kit: StapleKit, id: string) => kit.staples.find((s) => s.alternatives.includes(id))?.id ?? id

/** Each plain salad or vegetable sticks once, as the evening can have it: itself, or its stand-in. */
function freshServed(kit: StapleKit, diet: Diet | undefined, ids: readonly string[]): Staple[] {
  const bases = [...new Set(ids.map((id) => baseOf(kit, id)))]
  return bases.map((id) => servable(kit, id, diet)).filter((s): s is Staple => Boolean(s && isFresh(s)))
}

/**
 * The evening's plain salad or vegetable sticks among those the composer offers (`greens`, best first): never the one
 * served the evening before or after, at most `GREEN_PER_PLAN` times in the plan, the least used first. A stand-in counts
 * as the staple it stands in for. Null leaves the evening to a side recipe.
 */
export function pickGreen(kit: StapleKit, diet: Diet | undefined, greens: readonly string[], used: readonly string[], near: readonly string[]): Staple | null {
  const count = (id: string) => used.filter((u) => baseOf(kit, u) === id).length
  const nearBases = near.map((id) => baseOf(kit, id))
  const ok = freshServed(kit, diet, greens).filter((s) => {
    const base = baseOf(kit, s.id)
    return !nearBases.includes(base) && count(base) < GREEN_PER_PLAN
  })
  return ok.sort((a, b) => count(baseOf(kit, a.id)) - count(baseOf(kit, b.id)))[0] ?? null
}

/** Byt on a plain salad or vegetable sticks: the next green staple the evening can have; null when there is no other. */
export function nextGreen(current: string, kit: StapleKit, diet: Diet | undefined): Staple | null {
  const cycle = freshServed(kit, diet, kit.staples.filter(isFresh).sort((a, b) => a.sort - b.sort).map((s) => s.id))
  const at = baseOf(kit, current)
  const next = cycle[(cycle.findIndex((s) => baseOf(kit, s.id) === at) + 1) % Math.max(cycle.length, 1)]
  return next && baseOf(kit, next.id) !== at ? next : null
}

/** Byt on a staple: the source's staple first, then the cuisine's ranking, each as the evening can have it. */
export function stapleCycle(main: Main, kit: StapleKit, diet: Diet | undefined): Staple[] {
  const tip = tipsOf(main).find((t) => t.staple)?.staple
  const out: Staple[] = []
  for (const id of [...(tip ? [tip] : []), ...cuisineStaples(main, kit)]) {
    const s = servable(kit, id, diet)
    if (s && !out.some((o) => o.id === s.id)) out.push(s)
  }
  return out
}

/**
 * The next way of making the same staple that the evening can have, back to the first after the last: the staple, then
 * its tiers from quick to best, then variants without a tier. Null when there is no other.
 */
export function stapleVariant(kit: StapleKit, current: Pick<Staple, 'id' | 'variant_of'>, diet: Diet | undefined): Staple | null {
  const base = (byId(kit, current.id) ?? current).variant_of ?? current.id
  const order = (s: Staple) => (s.id === base ? -1 : s.tier ?? Number.MAX_SAFE_INTEGER)
  const group = kit.staples.filter((s) => s.id === base || s.variant_of === base).sort((a, b) => order(a) - order(b) || a.sort - b.sort)
  const at = group.findIndex((s) => s.id === current.id)
  for (let i = 1; i < group.length; i++) {
    const next = group[(at + i) % group.length]
    if (canServe(next, diet)) return next
  }
  return null
}

/** The staple after `current` (or the staple `current` is a variant of) in the cycle, back to the start after the last; null when there is no other. */
export function nextStaple(main: Main, current: string | null, kit: StapleKit, diet: Diet | undefined): Staple | null {
  const cycle = stapleCycle(main, kit, diet)
  const base = (current && byId(kit, current)?.variant_of) || current
  const next = cycle[(cycle.findIndex((s) => s.id === base) + 1) % Math.max(cycle.length, 1)]
  return next && next.id !== base ? next : null
}

/** The main as a side recipe sees it once a staple is on the plate: it has its starch, so no starchy side goes on top. */
export function withStaple(p: Pairing, staple: Pick<Staple, 'starch_kind'> | null): Pairing {
  return staple?.starch_kind ? { ...p, stivelse: 'full', starch_kind: staple.starch_kind } : p
}

/** A vegetable soup without protein takes a topping: crisp bacon, or its stand-in on an evening that cannot have it. */
export const takesTopping = (main: Main) => {
  const p = main.pairing
  return Boolean(p?.soup && p.protein === 'none' && p.groent !== 'none')
}

/** The soup's topping: the cuisine's first that the evening can have, as itself or a stand-in; none for other dishes. */
export function soupTopping(main: Main, kit: StapleKit, diet: Diet | undefined): Staple | null {
  if (!takesTopping(main)) return null
  const ranked = (kit.toppings ?? []).filter((r) => r.cuisine === main.pairing!.cuisine).sort((a, b) => a.rank - b.rank)
  for (const r of ranked) {
    const s = servable(kit, r.staple_id, diet)
    if (s) return s
  }
  return null
}

/** The staple's name on the plan: the source's own words when it suggested this staple ("groft brød"), else the staple's. */
export function stapleLabel(main: Main | null, staple: Pick<Staple, 'id' | 'name'>): string {
  return tipsOf(main ?? {}).find((t) => t.staple === staple.id)?.name ?? staple.name
}

export const fromSource = (main: Main | null, staple: Pick<Staple, 'id'>) => tipsOf(main ?? {}).some((t) => t.staple === staple.id)
