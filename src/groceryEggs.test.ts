import { describe, expect, it } from 'vitest'
import { buildList, formatAmounts, type Line } from './grocery'
import { factsFor, line as baseLine } from './testFixtures'

const PART = { ...factsFor('citronsaft')!, citrus_part: null, buy_as: 'æg' }
const line = (recipe_id: string, i: number, raw: string, name: string) =>
  baseLine(recipe_id, i, raw, { name, category: 'egg', shop: name === 'æg' ? null : PART, buy: null })
const rows = (lines: Line[]) => buildList(lines, 4, new Map([['a', 1], ['b', 2]])).map((i) => `${i.key} ${formatAmounts(i.amounts)}`.trim())

describe('egg yolks and whites in the shopping list', () => {
  it('takes yolks and whites from the same eggs', () => {
    expect(rows([line('a', 0, '3 æggeblommer', 'æggeblomme'), line('a', 1, '3 æggehvider', 'æggehvide')])).toEqual(['æg 3'])
  })
  it('adds the eggs a recipe needs whole', () => {
    expect(rows([line('a', 0, '2 æg', 'æg'), line('b', 0, '4 æggeblommer', 'æggeblomme'), line('b', 1, '1 æggehvide', 'æggehvide')])).toEqual(['æg 6'])
  })
  it('keeps measured whites as their own item', () => {
    expect(rows([line('a', 0, '1 dl æggehvider', 'æggehvide'), line('b', 0, '2 æg', 'æg')])).toEqual(['æg 2', 'æggehvide 1 dl'])
  })
  it('lists eggs without a number when a yolk has none', () => {
    const items = buildList([line('a', 0, 'æggeblomme til pensling', 'æggeblomme')], 4, new Map([['a', 1]]))
    expect(items.map((i) => i.key)).toEqual(['æg'])
    expect(items[0].amounts).toEqual([{ qty: null, unit: null }])
  })
  it('keeps substitutes such as cream on their own path', () => {
    expect(rows([baseLine('a', 0, '2 dl piskefløde', { name: 'piskefløde' })])).toEqual(['fløde 2 dl'])
  })
})
