import type { Candidate, CourseCounts, CourseKey, PortionRule } from './festModel'

/** How much of a recipe to make for its place on the menu: `servings` in the recipe's own unit, `pieces` when it counts pieces. */
export type Portion = { servings: number; pieces: boolean }

const ruleOf = (rules: PortionRule[], course: CourseKey, kind: PortionRule['kind']) => rules.find((r) => r.course === course && r.kind === kind)

/**
 * A dish tagged for its course is made for everyone at full size. Several dishes in a course share its portion. A main
 * served as a forret or mellemret shrinks by the sourced factor of its kind. Snacks counted in pieces are a number of
 * pieces per guest across the snacks.
 */
export function portionOf(r: Candidate, course: CourseKey, counts: CourseCounts, people: number, rules: PortionRule[]): Portion {
  const n = Math.max(1, counts[course] ?? 1)
  const split = ruleOf(rules, course, 'split') ? n : 1
  const pieces = ruleOf(rules, course, 'snack_pieces')
  if (pieces?.per_guest && r.pairing.yield_unit === 'stk') return { servings: Math.ceil((pieces.per_guest * people) / n), pieces: true }
  const kind = r.pairing.portion_kind ? ruleOf(rules, course, r.pairing.portion_kind) : undefined
  return { servings: Math.ceil((people * (kind?.factor ?? 1)) / split - 1e-9), pieces: false }
}

export const portionText = (p: Portion) => (p.pieces ? `${p.servings} stk.` : `${p.servings} ${p.servings === 1 ? 'portion' : 'portioner'}`)
