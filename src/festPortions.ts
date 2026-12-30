import type { Candidate, CourseCounts, CourseKey, PortionRule } from './festModel'

/**
 * A recipe's place on the menu. `servings` is what the menu shows: a portion for every guest, pieces when the course
 * counts pieces, whole recipes as written for `batch`. `made` is how much to make and buy, in the recipe's own unit.
 */
export type Portion = { servings: number; made: number; pieces: boolean; batch: boolean }

const ruleOf = (rules: PortionRule[], course: CourseKey, kind: PortionRule['kind']) => rules.find((r) => r.course === course && r.kind === kind)

/**
 * A dish tagged for its course is made for everyone. Several dishes in a course share its portion. A main served as a
 * forret or mellemret shrinks by the sourced factor of its kind, and a course with a share rule (snacks with drinks)
 * makes a portion for that share of the guests. A course counted in pieces gives each guest that many pieces. A recipe
 * that yields one thing (a cake, a jar) is made as many times as its stated servings need, or once when it states
 * none; a hovedret never counts in batches. Cheese-board accompaniments are made once for the menu.
 */
export function portionOf(r: Candidate, course: CourseKey, counts: CourseCounts, people: number, rules: PortionRule[]): Portion {
  const n = Math.max(1, counts[course] ?? 1)
  const split = ruleOf(rules, course, 'split') ? n : 1
  const counted = r.pairing.yield_unit === 'stk'
  if (course !== 'hovedret' && ruleOf(rules, course, 'batch')) return { servings: 1, made: 1, pieces: false, batch: true }
  const pieces = ruleOf(rules, course, 'pieces')
  if (pieces?.per_guest && counted) {
    const stk = Math.ceil((pieces.per_guest * people) / n)
    return { servings: stk, made: stk, pieces: true, batch: false }
  }
  const kind = r.pairing.portion_kind ? ruleOf(rules, course, r.pairing.portion_kind) : undefined
  const share = counted ? undefined : ruleOf(rules, course, 'share')
  const eating = (people * (kind?.factor ?? 1) * (share?.factor ?? 1)) / split
  if (course !== 'hovedret' && r.pairing.batch) {
    const serves = r.pairing.batch_servings
    const times = serves ? Math.max(1, Math.ceil(eating / serves - 1e-9)) : 1
    return { servings: times, made: times, pieces: false, batch: true }
  }
  if (counted) {
    const stk = Math.ceil(eating - 1e-9)
    return { servings: stk, made: stk, pieces: true, batch: false }
  }
  return { servings: people, made: eating, pieces: false, batch: false }
}

/** A portion made smaller than the recipe's own, as a starter or one of several dishes in a course. */
export const smaller = (p: Portion) => !p.batch && !p.pieces && p.made < p.servings - 1e-9

export const portionText = (p: Portion) => (p.batch ? `${p.servings} ${p.servings === 1 ? 'opskrift' : 'opskrifter'}` : p.pieces ? `${p.servings} stk.` : `${p.servings} ${smaller(p) ? 'små ' : ''}${p.servings === 1 ? 'portion' : 'portioner'}`)
