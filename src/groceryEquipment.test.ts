import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'

const line = (i: number, raw: string, name: string | null): Line => ({
  recipe_id: 'a', ingredient_index: i, raw, name, category: 'other',
  parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
})

describe('kitchen equipment in the shopping list', () => {
  it('puts tools a recipe lists next to its ingredients on their own checklist, without amounts', () => {
    const items = buildList([
      line(0, '500 g svinemørbrad', 'svinemørbrad'),
      line(1, 'kødsnor', 'kødsnor'),
      line(2, '8 træspyd', 'træspyd'),
      line(3, 'bagepapir', 'bagepapir'),
    ], 4, new Map([['a', 1]]))
    expect(items.filter((i) => i.category !== 'equipment').map((i) => i.key)).toEqual(['svinemørbrad'])
    const tools = items.filter((i) => i.category === 'equipment')
    expect(tools.map((i) => i.key).sort()).toEqual(['bagepapir', 'kødsnor', 'træspyd'])
    expect(tools.every((i) => i.amounts.length === 0)).toBe(true)
  })
  it('keeps a line whose text only mentions a tool when it is not mapped to one', () => {
    const items = buildList([line(0, 'form', null)], 4, new Map([['a', 1]]))
    expect(items.map((i) => i.key)).toEqual(['form'])
  })
})
