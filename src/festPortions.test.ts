import { describe, expect, it } from 'vitest'
import type { Candidate, PortionRule } from './festModel'
import { portionOf, portionText } from './festPortions'

const RULES: PortionRule[] = [
  ...(['forret', 'mellemret'] as const).flatMap((course) => [
    { course, kind: 'soup' as const, factor: 0.56, per_guest: null },
    { course, kind: 'fish' as const, factor: 0.43, per_guest: null },
  ]),
  ...(['snacks', 'forret', 'hovedret', 'dessert', 'petit_four'] as const).map((course) => ({ course, kind: 'split' as const, factor: null, per_guest: null })),
  { course: 'snacks', kind: 'pieces', factor: null, per_guest: 5 },
  { course: 'snacks', kind: 'share', factor: 0.5, per_guest: null },
  { course: 'petit_four', kind: 'pieces', factor: null, per_guest: 2 },
  { course: 'ost', kind: 'batch', factor: null, per_guest: null },
]

const dish = (pairing: Partial<Candidate['pairing']>) => ({ pairing: { course_fit: 'classic', menu_match: true, ...pairing } }) as Candidate

describe('festmenu portions', () => {
  it('makes a dish of its own course for everyone', () => {
    expect(portionText(portionOf(dish({}), 'hovedret', { hovedret: 1 }, 8, RULES))).toBe('8 portioner')
  })

  it('splits a course over its dishes, each a small portion for every guest', () => {
    expect(portionText(portionOf(dish({}), 'dessert', { dessert: 3 }, 8, RULES))).toBe('8 små portioner')
    expect(portionOf(dish({}), 'dessert', { dessert: 3 }, 8, RULES)).toEqual({ servings: 8, made: 8 / 3, pieces: false, batch: false })
  })

  it('shows a main soup or fish served as a starter for every guest, made smaller by its sourced factor', () => {
    expect(portionOf(dish({ portion_kind: 'soup' }), 'forret', { forret: 1 }, 8, RULES)).toMatchObject({ servings: 8, made: 8 * 0.56 })
    expect(portionText(portionOf(dish({ portion_kind: 'fish' }), 'mellemret', { mellemret: 1 }, 10, RULES))).toBe('10 små portioner')
    expect(portionText(portionOf(dish({ portion_kind: 'fish' }), 'hovedret', { hovedret: 1 }, 10, RULES))).toBe('10 portioner')
    expect(portionOf(dish({ portion_kind: 'fish' }), 'mellemret', { mellemret: 1 }, 10, RULES).made).toBeCloseTo(4.3)
  })

  it('counts snacks and petit fours in pieces per guest across the course, and a snack in portions for half the guests', () => {
    expect(portionText(portionOf(dish({ yield_unit: 'stk' }), 'snacks', { snacks: 2 }, 8, RULES))).toBe('20 stk.')
    expect(portionOf(dish({ yield_unit: 'personer' }), 'snacks', { snacks: 2 }, 8, RULES)).toMatchObject({ servings: 8, made: 2 })
    expect(portionText(portionOf(dish({ yield_unit: 'stk' }), 'petit_four', { petit_four: 1 }, 8, RULES))).toBe('16 stk.')
  })

  it('says pieces for a recipe that counts pieces in any course', () => {
    expect(portionText(portionOf(dish({ yield_unit: 'stk' }), 'dessert', { dessert: 1 }, 8, RULES))).toBe('8 stk.')
  })

  it('makes a cake as many times as its stated servings need, once when it states none', () => {
    expect(portionText(portionOf(dish({ batch: true, batch_servings: 8 }), 'dessert', { dessert: 1 }, 20, RULES))).toBe('3 opskrifter')
    expect(portionText(portionOf(dish({ batch: true, batch_servings: 8 }), 'dessert', { dessert: 2 }, 20, RULES))).toBe('2 opskrifter')
    expect(portionText(portionOf(dish({ batch: true, batch_servings: 12 }), 'dessert', { dessert: 1 }, 6, RULES))).toBe('1 opskrift')
    expect(portionText(portionOf(dish({ batch: true }), 'dessert', { dessert: 1 }, 20, RULES))).toBe('1 opskrift')
    expect(portionText(portionOf(dish({ batch: true, batch_servings: 4 }), 'ost', { ost: 1 }, 20, RULES))).toBe('1 opskrift')
  })

  it('makes accompaniments and one-thing yields once for the menu, but never a hovedret', () => {
    expect(portionOf(dish({}), 'ost', { ost: 1 }, 20, RULES)).toEqual({ servings: 1, made: 1, pieces: false, batch: true })
    expect(portionText(portionOf(dish({ batch: true }), 'petit_four', { petit_four: 1 }, 8, RULES))).toBe('1 opskrift')
    expect(portionOf(dish({ batch: true }), 'hovedret', { hovedret: 1 }, 8, RULES).batch).toBe(false)
  })
})
