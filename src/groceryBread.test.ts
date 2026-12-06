import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'

const line = (recipe_id: string, i: number, raw: string, name: string, recipe_servings = '4'): Line => ({
  recipe_id, ingredient_index: i, raw, name, category: 'grain',
  parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings,
})

const qty = (lines: Line[], servings: number, people?: number, key = 'burgerbolle') =>
  buildList(lines, servings, new Map(), people).find((i) => i.key === key)?.amounts[0]?.qty

describe('bread follows the number of people', () => {
  it('gives two adults and two children a bun each, though they eat three portions', () => {
    expect(qty([line('a', 0, '4 stk. burgerbolle', 'burgerbolle')], 3, 4)).toBe(4)
  })
  it('keeps a recipe that plans half a pita per person at half', () => {
    expect(qty([line('a', 0, '2 pitabrød', 'pitabrød')], 3, 4, 'pitabrød')).toBe(2)
  })
  it('scales by portions when the household size is unknown', () => {
    expect(qty([line('a', 0, '4 stk. burgerbolle', 'burgerbolle')], 3)).toBe(3)
  })
  it('leaves other ingredients on portions', () => {
    expect(qty([line('a', 0, '8 stk æg', 'æg')], 3, 4, 'æg')).toBe(6)
  })
})
