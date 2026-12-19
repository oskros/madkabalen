import { fitsDiet, type Diet, type DishDiet } from './diet.ts'
import type { Pairing, ServedTip, StarchKind } from './pairing.ts'

export type StapleKind = 'ris' | 'kartofler' | 'brød' | 'pasta' | 'nudler' | 'bulgur' | 'couscous' | 'quinoa' | 'topping'

/**
 * A plain single-ingredient starch a dinner can carry next to its side recipe ("+ ris"), as household_staples() gives
 * it: `allowed` is false when the household's diet, allergies or avoided ingredients rule out its ingredient, and
 * `alternatives` stand in for it then, in order.
 */
export type Staple = {
  id: string
  name: string
  kind: StapleKind
  /** Null on a topping, which brings no starch. */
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
}

/** A cuisine's staples, best first; soup rows rank the bread a soup takes. */
export type StapleRank = { cuisine: string; staple_id: string; rank: number; soup: boolean }

/** A cuisine's soup toppings, best first. */
export type ToppingRank = { cuisine: string; staple_id: string; rank: number }

/** The side families a main that wants a side takes, by its dish type; the main takes the rows of its lowest priority. */
export type SideFit = { dish_type: string; priority: number; side_family: string; starch_kinds: string[] | null }

export type StapleKit = { staples: Staple[]; ranks: StapleRank[]; toppings?: ToppingRank[]; fits?: SideFit[] }

type Main = { pairing?: Pairing | null; dish_type?: string[] | null }

/** The starch each kind of source tip brings. */
export const KIND_STARCH: Record<string, StarchKind> = {
  ris: 'rice', kartofler: 'potato', brød: 'bread', pasta: 'pasta', nudler: 'pasta', bulgur: 'grain', couscous: 'grain', quinoa: 'grain',
}

export const stapleDiet = (s: Pick<Staple, 'is_vegetarian' | 'is_vegan'>): DishDiet => ({ vegan: s.is_vegan, vegetarian: s.is_vegetarian, pescetarian: s.is_vegetarian })

const byId = (kit: StapleKit, id: string) => kit.staples.find((s) => s.id === id) ?? null

/** The household may eat it, and it keeps the evening's diet: naan is not vegan. */
export const canServe = (s: Staple, diet: Diet | undefined) => s.allowed && fitsDiet(stapleDiet(s), diet)

/** The staple itself when the evening can have it, else the first of its stand-ins that it can, else none. */
export function servable(kit: StapleKit, id: string, diet: Diet | undefined): Staple | null {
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
export function sourceStaple(main: Main, kit: StapleKit, diet: Diet | undefined): Staple | null {
  const tip = tipsOf(main).find((t) => t.staple)
  return tip ? servable(kit, tip.staple!, diet) : null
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
export function fallbackStaple(main: Main, kit: StapleKit, diet: Diet | undefined, near: readonly string[] = []): Staple | null {
  const ranked = cuisineStaples(main, kit)
  const pick = ranked.find((id) => !near.includes(id)) ?? ranked[0]
  return pick ? servable(kit, pick, diet) : null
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

/** The staple after `current` in the cycle, back to the start after the last; null when there is no other. */
export function nextStaple(main: Main, current: string | null, kit: StapleKit, diet: Diet | undefined): Staple | null {
  const cycle = stapleCycle(main, kit, diet)
  const next = cycle[(cycle.findIndex((s) => s.id === current) + 1) % Math.max(cycle.length, 1)]
  return next && next.id !== current ? next : null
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

/** The side families a main that wants a side takes, from the rows of its dish type; none when it does not want one. */
export function wantedFits(main: Main, kit: StapleKit | undefined): SideFit[] {
  if (!main.pairing?.wants_side || !kit?.fits) return []
  const rows = kit.fits.filter((f) => (main.dish_type ?? []).includes(f.dish_type))
  const first = Math.min(...rows.map((f) => f.priority))
  return rows.filter((f) => f.priority === first)
}

/** The side is one of the families the main takes; fries count only with full starch of a listed kind, so vegetable or polenta fritters do not. */
export const fitsWanted = (fits: SideFit[], side: { pairing?: Pairing | null }) =>
  fits.some((f) => {
    const p = side.pairing
    return p?.side_family === f.side_family && (!f.starch_kinds || (p.stivelse === 'full' && f.starch_kinds.includes(p.starch_kind ?? 'none')))
  })

/** The source names a side that is no plain staple: a salad, a starch salad or a prepared side. */
export const hasSideTip = (main: Main) => tipsOf(main).some((t) => !t.staple)

/**
 * How well a side recipe matches what the source serves the dish with: 2 when the tip lists it, 1 when it is the
 * tip's kind (a salad for a salad, vegetables for vegetables, the same starch for a starch salad), else 0.
 */
export function sidePreference(main: Main, side: { id: string; pairing?: Pairing | null }): number {
  const tips = tipsOf(main).filter((t) => !t.staple)
  if (tips.some((t) => t.sides?.includes(side.id))) return 2
  const p = side.pairing
  if (!p) return 0
  const fits = (t: ServedTip) =>
    t.kind === 'salat' ? p.friskhed === 'full' && p.stivelse !== 'full'
      : t.kind === 'grøntsager' ? p.groent === 'full'
      : KIND_STARCH[t.kind] ? p.stivelse === 'full' && p.starch_kind === KIND_STARCH[t.kind]
      : false
  return tips.some(fits) ? 1 : 0
}

/** The staple's name on the plan: the source's own words when it suggested this staple ("groft brød"), else the staple's. */
export function stapleLabel(main: Main | null, staple: Pick<Staple, 'id' | 'name'>): string {
  return tipsOf(main ?? {}).find((t) => t.staple === staple.id)?.name ?? staple.name
}

export const fromSource = (main: Main | null, staple: Pick<Staple, 'id'>) => tipsOf(main ?? {}).some((t) => t.staple === staple.id)
