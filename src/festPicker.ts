import { keyOverlap } from '../supabase/functions/_shared/variety'
import type { Candidate, CourseCounts, CourseKey, CourseType, Focus } from './festModel'

export type Placed = { course: CourseKey; slot: number; recipe: Candidate | null }
/** A rule a dish on the menu breaks, because nothing in its pool kept it. */
export type Bend = 'theme' | 'kitchen' | 'festive' | 'flow' | 'repeat'

/** The hovedret sets the protein and the weight of the meal, so it is chosen first. */
const FILL_ORDER: CourseKey[] = ['hovedret', 'forret', 'mellemret', 'dessert', 'ost', 'snacks', 'petit_four']

type Rung = { possible: boolean; overlap: number; protein: boolean; season: boolean; flow: boolean; theme: boolean; kitchen: boolean; veg: boolean; festive: boolean }

const STRICT: Rung = { possible: false, overlap: 0, protein: true, season: true, flow: true, theme: true, kitchen: true, veg: true, festive: true }

/** Each rung lets a little more through; a dish is taken from the first rung anything in its pool fits. A festive hovedret, one kitchen and no repeated vegetable hold longest. */
export const RUNGS: readonly Rung[] = [
  STRICT,
  { ...STRICT, season: false },
  { ...STRICT, season: false, possible: true },
  { ...STRICT, season: false, possible: true, overlap: 1 },
  { ...STRICT, season: false, possible: true, overlap: 3, protein: false },
  { ...STRICT, season: false, possible: true, overlap: 3, protein: false, veg: false },
  { ...STRICT, season: false, possible: true, overlap: 3, protein: false, veg: false, theme: false, kitchen: false },
  { ...STRICT, season: false, possible: true, overlap: 3, protein: false, veg: false, flow: false },
  { ...STRICT, season: false, possible: true, overlap: Infinity, protein: false, veg: false, flow: false, theme: false, kitchen: false },
  { possible: true, overlap: Infinity, protein: false, season: false, flow: false, theme: false, kitchen: false, veg: false, festive: false },
]

const proteinOf = (r: Candidate) => (r.main_protein && r.main_protein !== 'none' && r.main_protein !== 'plant' ? r.main_protein : null)

const heavy = (r: Candidate) => r.pairing.tyngde === 'heavy'

/**
 * Light, heavy at the hovedret, light again: a rich dessert or ost only after a light hovedret and never both, a rich
 * petit four always. A rich hovedret does not come before a rich dessert or ost already on the menu.
 */
export function flowFits(r: Candidate, type: CourseType, mains: Candidate[], after: { type: CourseType; dish: Candidate }[] = []): boolean {
  if (!heavy(r)) return true
  if (type.course === 'hovedret') return !after.some((a) => a.type.heavy === 'light_main' && heavy(a.dish))
  if (type.heavy === 'always') return true
  if (type.heavy === 'light_main') return !mains.some(heavy) && !after.some((a) => a.type.heavy === 'light_main' && a.type.course !== type.course && heavy(a.dish))
  return false
}

/** The same meat or fish only once on a menu, unless the menu's focus is that meat or fish. */
export function proteinOnce(r: Candidate, others: Candidate[], focus: Focus | undefined): boolean {
  const p = proteinOf(r)
  if (!p || focus?.main_proteins?.includes(p)) return true
  return !others.some((o) => proteinOf(o) === p)
}

const vegOf = (r: Candidate) => r.pairing.veg_keys ?? []

/** A dish's heroes without its garnish, then its key vegetables: what makes a course taste of itself. */
export function festKeys(r: Candidate): { heroes: string[]; proteins: string[] } {
  const seen = new Set(r.pairing.veg_seen ?? [])
  const veg = vegOf(r)
  return { heroes: [...new Set([...(r.heroes ?? []).filter((h) => !seen.has(h) || veg.includes(h)), ...veg])], proteins: r.proteins ?? [] }
}

const keyList = (r: Candidate) => {
  const k = festKeys(r)
  return [...k.heroes, ...k.proteins]
}

const keysOf = (dishes: Candidate[]) => new Set(dishes.flatMap(keyList))

/** A key vegetable belongs to one course of the menu. */
export const vegFits = (r: Candidate, others: Candidate[]) => {
  const taken = new Set(others.flatMap(vegOf))
  return !vegOf(r).some((v) => taken.has(v))
}

const NEUTRAL = 'neutral'

/** A course that keeps to a kitchen matches it or fits any kitchen. A dish of unknown kitchen counts as one that fits any. */
export const kitchenFits = (r: Candidate, type: CourseType, kitchen: string | null) =>
  !type.kitchen_applies || !kitchen || !r.pairing.cuisine || r.pairing.cuisine === kitchen || r.pairing.cuisine === NEUTRAL

/** A hovedret is a dish to celebrate with, not an everyday one. */
export const festiveFits = (r: Candidate, type: CourseType) => type.course !== 'hovedret' || r.pairing.festive !== false

type Placing = { type: CourseType; others: Candidate[]; mains: Candidate[]; after: { type: CourseType; dish: Candidate }[]; kitchen: string | null }

function fits(r: Candidate, rung: Rung, { type, others, mains, after, kitchen }: Placing, focus: Focus | undefined): boolean {
  if (!rung.possible && r.pairing.course_fit !== 'classic') return false
  if (rung.festive && !festiveFits(r, type)) return false
  if (rung.theme && !r.pairing.menu_match) return false
  if (rung.kitchen && !kitchenFits(r, type, kitchen)) return false
  if (rung.season && (r.off_season ?? 0) > 0) return false
  if (rung.flow && !flowFits(r, type, mains, after)) return false
  if (rung.protein && !proteinOnce(r, others, focus)) return false
  if (rung.veg && !vegFits(r, others)) return false
  return keyOverlap(festKeys(r), keysOf(others)) <= rung.overlap
}

/**
 * `cuisine`: the kitchen the menu was given, if any. `inTime`: whether a dish's do-ahead can still start on time; a
 * dish that cannot is not offered.
 */
export type Ctx = { types: CourseType[]; pools: Partial<Record<CourseKey, Candidate[]>>; focus: Focus | undefined; cuisine?: string | null; inTime?: (r: Candidate) => boolean }

/** The menu's kitchen: the one it was given, else the first kitchen among its dishes, the hovedret first. */
export function menuKitchen(placed: Placed[], ctx: Pick<Ctx, 'types' | 'cuisine'>, except?: Placed): string | null {
  if (ctx.cuisine) return ctx.cuisine
  for (const course of FILL_ORDER) {
    if (!ctx.types.find((t) => t.course === course)?.kitchen_applies) continue
    const hit = placed.find((p) => p !== except && p.course === course && p.recipe?.pairing.cuisine && p.recipe.pairing.cuisine !== NEUTRAL)
    if (hit) return hit.recipe!.pairing.cuisine!
  }
  return null
}

const dishesOf = (placed: Placed[], except?: Placed) => placed.filter((p) => p !== except && p.recipe).map((p) => p.recipe!)
const mainsOf = (placed: Placed[], except?: Placed) => placed.filter((p) => p !== except && p.course === 'hovedret' && p.recipe).map((p) => p.recipe!)
const placedWith = (placed: Placed[], types: CourseType[], except?: Placed) => placed.flatMap((p) => {
  const type = types.find((t) => t.course === p.course)
  return p !== except && p.recipe && type ? [{ type, dish: p.recipe }] : []
})

/** The best dish for one place against everything else on the menu, skipping `skip`; null when the pool is empty. */
export function pickFor(at: Placed, placed: Placed[], ctx: Ctx, skip: Set<string> = new Set()): Candidate | null {
  const type = ctx.types.find((t) => t.course === at.course)
  if (!type) return null
  const others = dishesOf(placed, at)
  const taken = new Set(others.map((d) => d.id))
  const open = (ctx.pools[at.course] ?? []).filter((r) => !taken.has(r.id) && !skip.has(r.id) && (ctx.inTime?.(r) ?? true))
  const placing: Placing = { type, others, mains: mainsOf(placed, at), after: placedWith(placed, ctx.types, at), kitchen: menuKitchen(placed, ctx, at) }
  for (const rung of RUNGS) {
    const hit = open.find((r) => fits(r, rung, placing, ctx.focus))
    if (hit) return hit
  }
  return null
}

/** Every place of the menu filled, the hovedret first; the `kept` dishes stay where they are and the rest are picked around them. */
export function fillMenu(counts: CourseCounts, ctx: Ctx, kept: Placed[] = []): Placed[] {
  const placed = kept.filter((p) => p.slot <= (counts[p.course] ?? 0))
  for (const course of FILL_ORDER) {
    for (let slot = 1; slot <= (counts[course] ?? 0); slot++) {
      if (placed.some((p) => p.course === course && p.slot === slot)) continue
      const at: Placed = { course, slot, recipe: null }
      at.recipe = pickFor(at, placed, ctx)
      placed.push(at)
    }
  }
  const order = (p: Placed) => FILL_ORDER.indexOf(p.course) * 10 + p.slot
  return placed.sort((a, b) => order(a) - order(b))
}

export const pickMenu = (counts: CourseCounts, ctx: Ctx): Placed[] => fillMenu(counts, ctx)

/** Byt: the next dish for one place that was not shown there yet. */
export function swap(at: Placed, placed: Placed[], ctx: Ctx, seen: Set<string>): Candidate | null {
  return pickFor(at, placed, ctx, new Set([...seen, ...(at.recipe ? [at.recipe.id] : [])]))
}

/** Byt through the whole pool before any dish comes back, then round again in the same order. */
export function bytNext(at: Placed, placed: Placed[], ctx: Ctx, seen: Set<string>): { next: Candidate | null; seen: Set<string> } {
  const next = swap(at, placed, ctx, seen)
  if (next) return { next, seen: new Set([...seen, ...(at.recipe ? [at.recipe.id] : [])]) }
  return { next: seen.size ? swap(at, placed, ctx, new Set()) : null, seen: new Set() }
}

const servedAt = (ctx: Ctx, p: Placed) => (ctx.types.find((t) => t.course === p.course)?.position ?? 0) * 10 + p.slot

/** What a dish repeats from a dish served before it: a shared ingredient, or else the same meat or fish. The focus's own protein may repeat. */
export function repeatOf(at: Placed, placed: Placed[], ctx: Ctx): { key: string } | { protein: string } | null {
  const r = at.recipe
  if (!r) return null
  const before = placed.filter((p) => p !== at && p.recipe && servedAt(ctx, p) < servedAt(ctx, at)).map((p) => p.recipe!)
  const keys = keysOf(before)
  const focusProtein = !!proteinOf(r) && !!ctx.focus?.main_proteins?.includes(proteinOf(r)!)
  const proteins = new Set(r.proteins ?? [])
  const shared = [...new Set(keyList(r))].filter((k) => keys.has(k) && !(focusProtein && proteins.has(k)))
  const weight = shared.reduce((n, k) => n + (proteins.has(k) ? 2 : 1), 0)
  const veg = vegOf(r).find((v) => before.some((d) => vegOf(d).includes(v)))
  if (veg) return { key: veg }
  if (weight > 1) return { key: shared.find((k) => proteins.has(k)) ?? shared[0] }
  if (!proteinOnce(r, before, ctx.focus)) return { protein: proteinOf(r)! }
  return null
}

/** What a placed dish bends, for a quiet note on its card. */
export function bends(at: Placed, placed: Placed[], ctx: Ctx): Bend[] {
  const r = at.recipe
  const type = ctx.types.find((t) => t.course === at.course)
  if (!r || !type) return []
  const out: Bend[] = []
  if (!festiveFits(r, type)) out.push('festive')
  if (!r.pairing.menu_match) out.push('theme')
  else if (!kitchenFits(r, type, menuKitchen(placed, ctx))) out.push('kitchen')
  if (!flowFits(r, type, mainsOf(placed, at), type.heavy === 'light_main' ? placedWith(placed, ctx.types, at) : [])) out.push('flow')
  if (repeatOf(at, placed, ctx)) out.push('repeat')
  return out
}

export const BEND_TEXT: Record<Exclude<Bend, 'repeat'>, string> = { theme: 'Uden for temaet', kitchen: 'Andet køkken', festive: 'Hverdagsret', flow: 'Tung ret' }
