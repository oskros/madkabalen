import { keyOverlap } from '../supabase/functions/_shared/variety'
import type { Candidate, CourseCounts, CourseKey, CourseType, Focus } from './festModel'

export type Placed = { course: CourseKey; slot: number; recipe: Candidate | null }
/** A rule a dish on the menu breaks, because nothing in its pool kept it. */
export type Bend = 'theme' | 'flow' | 'repeat'

/** The hovedret sets the protein and the weight of the meal, so it is chosen first. */
const FILL_ORDER: CourseKey[] = ['hovedret', 'forret', 'mellemret', 'dessert', 'ost', 'snacks', 'petit_four']

type Rung = { possible: boolean; overlap: number; protein: boolean; season: boolean; flow: boolean; theme: boolean }

/** Each rung lets a little more through; a dish is taken from the first rung anything in its pool fits. */
export const RUNGS: readonly Rung[] = [
  { possible: false, overlap: 0, protein: true, season: true, flow: true, theme: true },
  { possible: false, overlap: 0, protein: true, season: false, flow: true, theme: true },
  { possible: true, overlap: 1, protein: true, season: false, flow: true, theme: true },
  { possible: true, overlap: 3, protein: false, season: false, flow: true, theme: true },
  { possible: true, overlap: 3, protein: false, season: false, flow: false, theme: true },
  { possible: true, overlap: Infinity, protein: false, season: false, flow: false, theme: false },
]

const proteinOf = (r: Candidate) => (r.main_protein && r.main_protein !== 'none' && r.main_protein !== 'plant' ? r.main_protein : null)

const heavy = (r: Candidate) => r.pairing.tyngde === 'heavy'

/** Light, heavy at the hovedret, light again: a rich dessert only after a light hovedret, a rich petit four always. */
export function flowFits(r: Candidate, type: CourseType, mains: Candidate[]): boolean {
  if (!heavy(r) || type.heavy === 'always') return true
  if (type.heavy === 'light_main') return !mains.some(heavy)
  return false
}

/** The same meat or fish only once on a menu, unless the menu's focus is that meat or fish. */
export function proteinOnce(r: Candidate, others: Candidate[], focus: Focus | undefined): boolean {
  const p = proteinOf(r)
  if (!p || focus?.main_proteins?.includes(p)) return true
  return !others.some((o) => proteinOf(o) === p)
}

const keysOf = (dishes: Candidate[]) => new Set(dishes.flatMap((d) => [...(d.heroes ?? []), ...(d.proteins ?? [])]))

function fits(r: Candidate, rung: Rung, type: CourseType, others: Candidate[], mains: Candidate[], focus: Focus | undefined): boolean {
  if (!rung.possible && r.pairing.course_fit !== 'classic') return false
  if (rung.theme && !r.pairing.menu_match) return false
  if (rung.season && (r.off_season ?? 0) > 0) return false
  if (rung.flow && !flowFits(r, type, mains)) return false
  if (rung.protein && !proteinOnce(r, others, focus)) return false
  return keyOverlap(r, keysOf(others)) <= rung.overlap
}

export type Ctx = { types: CourseType[]; pools: Partial<Record<CourseKey, Candidate[]>>; focus: Focus | undefined }

const dishesOf = (placed: Placed[], except?: Placed) => placed.filter((p) => p !== except && p.recipe).map((p) => p.recipe!)
const mainsOf = (placed: Placed[], except?: Placed) => placed.filter((p) => p !== except && p.course === 'hovedret' && p.recipe).map((p) => p.recipe!)

/** The best dish for one place against everything else on the menu, skipping `skip`; null when the pool is empty. */
export function pickFor(at: Placed, placed: Placed[], ctx: Ctx, skip: Set<string> = new Set()): Candidate | null {
  const type = ctx.types.find((t) => t.course === at.course)
  if (!type) return null
  const others = dishesOf(placed, at)
  const taken = new Set(others.map((d) => d.id))
  const open = (ctx.pools[at.course] ?? []).filter((r) => !taken.has(r.id) && !skip.has(r.id))
  const mains = mainsOf(placed, at)
  for (const rung of RUNGS) {
    const hit = open.find((r) => fits(r, rung, type, others, mains, ctx.focus))
    if (hit) return hit
  }
  return null
}

/** Every place of the menu filled, the hovedret first. */
export function pickMenu(counts: CourseCounts, ctx: Ctx): Placed[] {
  const placed: Placed[] = []
  for (const course of FILL_ORDER) {
    for (let slot = 1; slot <= (counts[course] ?? 0); slot++) {
      const at: Placed = { course, slot, recipe: null }
      at.recipe = pickFor(at, placed, ctx)
      placed.push(at)
    }
  }
  return placed
}

/** Byt: the next dish for one place that was not shown there yet. */
export function swap(at: Placed, placed: Placed[], ctx: Ctx, seen: Set<string>): Candidate | null {
  return pickFor(at, placed, ctx, new Set([...seen, ...(at.recipe ? [at.recipe.id] : [])]))
}

/** What a placed dish bends, for a quiet note on its card. */
export function bends(at: Placed, placed: Placed[], ctx: Ctx): Bend[] {
  const r = at.recipe
  const type = ctx.types.find((t) => t.course === at.course)
  if (!r || !type) return []
  const others = dishesOf(placed, at)
  const out: Bend[] = []
  if (!r.pairing.menu_match) out.push('theme')
  if (!flowFits(r, type, mainsOf(placed, at))) out.push('flow')
  if (!proteinOnce(r, others, ctx.focus) || keyOverlap(r, keysOf(others)) > 1) out.push('repeat')
  return out
}

export const BEND_TEXT: Record<Bend, string> = { theme: 'Uden for temaet', flow: 'Tung ret', repeat: 'Gentager en råvare' }
