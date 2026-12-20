import { describe, expect, it, vi } from 'vitest'
import { pickServingVariants, variantCount } from './grocery'

vi.mock('./api', () => ({}))
const { browseVariant, sheetServings } = await import('./RecipeSheet')

const HOUSEHOLD = { servings: 3, adults: 2, child_ages: [6] }

describe('sheetServings', () => {
  it('keeps the source amounts when no servings are given', () => {
    expect(sheetServings({ household: HOUSEHOLD })).toEqual({ want: null, people: undefined })
  })
  it('scales a plan dinner to the household and counts its people', () => {
    expect(sheetServings({ household: HOUSEHOLD, servings: 3 })).toEqual({ want: 3, people: 3 })
  })
  it('scales a festmenu course to its portion without the household head count', () => {
    expect(sheetServings({ household: HOUSEHOLD, servings: 12 })).toEqual({ want: 12, people: undefined })
    expect(sheetServings({ household: HOUSEHOLD, servings: 3, pieces: true })).toEqual({ want: 3, people: undefined })
  })
})

describe('browseVariant', () => {
  const LINES = ['1 æg', '2 æg', '3 æg', '4 æg', '100 g mel'].map((raw) => ({ raw }))

  it('counts the head counts a recipe lists', () => {
    expect(variantCount(LINES)).toBe(4)
    expect(variantCount([{ raw: '2 æg' }, { raw: '100 g mel' }])).toBe(0)
  })
  it("shows the line for the recipe's own count, never the household's", () => {
    const pick = browseVariant('2 personer', variantCount(LINES))
    expect(pick).toBe(2)
    expect(pickServingVariants(LINES, pick).map((l) => l.raw)).toEqual(['2 æg', '100 g mel'])
  })
  it('takes the nearest line when the stated count is past the last one', () => {
    expect(browseVariant('6', 4)).toBe(4)
  })
  it('takes the first line when the recipe states no count', () => {
    expect(browseVariant(null, 4)).toBe(1)
    expect(browseVariant('', 4)).toBe(1)
  })
})
