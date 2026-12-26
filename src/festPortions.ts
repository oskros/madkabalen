import type { Candidate, CourseCounts, CourseKey, PortionRule } from './festModel'

/** How much of a recipe to make for its place on the menu: `servings` in the recipe's own unit, `pieces` when it counts pieces, `batch` when it is made once as written. */
export type Portion = { servings: number; pieces: boolean; batch: boolean }

const ruleOf = (rules: PortionRule[], course: CourseKey, kind: PortionRule['kind']) => rules.find((r) => r.course === course && r.kind === kind)

/**
 * A dish tagged for its course is made for everyone. Several dishes in a course share its portion. A main served as a
 * forret or mellemret shrinks by the sourced factor of its kind, and a course with a share rule (snacks with drinks)
 * makes a portion for that share of the guests. A course counted in pieces gives each guest that many pieces. An
 * accompaniment, and a recipe that yields one thing (a cake, a jar), is made once for the menu; a hovedret never is.
 */
export function portionOf(r: Candidate, course: CourseKey, counts: CourseCounts, people: number, rules: PortionRule[]): Portion {
  const n = Math.max(1, counts[course] ?? 1)
  const split = ruleOf(rules, course, 'split') ? n : 1
  const counted = r.pairing.yield_unit === 'stk'
  if (course !== 'hovedret' && (ruleOf(rules, course, 'batch') || r.pairing.batch)) return { servings: 1, pieces: false, batch: true }
  const pieces = ruleOf(rules, course, 'pieces')
  if (pieces?.per_guest && counted) return { servings: Math.ceil((pieces.per_guest * people) / n), pieces: true, batch: false }
  const kind = r.pairing.portion_kind ? ruleOf(rules, course, r.pairing.portion_kind) : undefined
  const share = counted ? undefined : ruleOf(rules, course, 'share')
  return { servings: Math.ceil((people * (kind?.factor ?? 1) * (share?.factor ?? 1)) / split - 1e-9), pieces: counted, batch: false }
}

export const portionText = (p: Portion) => (p.batch ? '1 opskrift' : p.pieces ? `${p.servings} stk.` : `${p.servings} ${p.servings === 1 ? 'portion' : 'portioner'}`)
