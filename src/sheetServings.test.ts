import { describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({}))
const { sheetServings } = await import('./RecipeSheet')

const HOUSEHOLD = { servings: 3, adults: 2, child_ages: [6] }

describe('sheetServings', () => {
  it('keeps the source amounts when no servings are given', () => {
    expect(sheetServings({ household: HOUSEHOLD })).toMatchObject({ scales: false, people: undefined })
  })
  it('scales a plan dinner to the household and counts its people', () => {
    expect(sheetServings({ household: HOUSEHOLD, servings: 3 })).toEqual({ want: 3, scales: true, people: 3 })
  })
  it('scales a festmenu course to its portion without the household head count', () => {
    expect(sheetServings({ household: HOUSEHOLD, servings: 12 })).toEqual({ want: 12, scales: true, people: undefined })
    expect(sheetServings({ household: HOUSEHOLD, servings: 3, pieces: true })).toEqual({ want: 3, scales: true, people: undefined })
  })
})
