import { describe, expect, it } from 'vitest'
import type { Candidate, PortionRule } from './festModel'
import { portionOf, portionText } from './festPortions'

const RULES: PortionRule[] = [
  ...(['forret', 'mellemret'] as const).flatMap((course) => [
    { course, kind: 'soup' as const, factor: 0.56, per_guest: null },
    { course, kind: 'fish' as const, factor: 0.43, per_guest: null },
  ]),
  ...(['snacks', 'forret', 'hovedret', 'dessert'] as const).map((course) => ({ course, kind: 'split' as const, factor: null, per_guest: null })),
  { course: 'snacks', kind: 'snack_pieces', factor: null, per_guest: 5 },
]

const dish = (pairing: Partial<Candidate['pairing']>) => ({ pairing: { course_fit: 'classic', menu_match: true, ...pairing } }) as Candidate

describe('festmenu portions', () => {
  it('makes a dish of its own course for everyone', () => {
    expect(portionText(portionOf(dish({}), 'hovedret', { hovedret: 1 }, 8, RULES))).toBe('8 portioner')
  })

  it('splits a course over its dishes, rounding up', () => {
    expect(portionOf(dish({}), 'dessert', { dessert: 3 }, 8, RULES).servings).toBe(3)
  })

  it('shrinks a main soup or fish served as a starter by its sourced factor', () => {
    expect(portionOf(dish({ portion_kind: 'soup' }), 'forret', { forret: 1 }, 8, RULES).servings).toBe(5)
    expect(portionOf(dish({ portion_kind: 'fish' }), 'mellemret', { mellemret: 1 }, 10, RULES).servings).toBe(5)
    expect(portionOf(dish({ portion_kind: 'pasta' }), 'forret', { forret: 1 }, 8, RULES).servings).toBe(8)
  })

  it('counts snacks in pieces per guest across the snacks', () => {
    const p = portionOf(dish({ yield_unit: 'stk' }), 'snacks', { snacks: 2 }, 8, RULES)
    expect(portionText(p)).toBe('20 stk.')
    expect(portionText(portionOf(dish({ yield_unit: 'personer' }), 'snacks', { snacks: 2 }, 8, RULES))).toBe('4 portioner')
  })
})
