import { describe, expect, it } from 'vitest'
import { buildList, formatAmounts, type Line } from './grocery'

const line = (recipe_id: string, i: number, raw: string, name: string): Line => ({
  recipe_id, ingredient_index: i, raw, name, category: 'fruit',
  parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
})
const list = (lines: Line[]) => buildList(lines, 4, new Map([['a', 1], ['b', 2], ['c', 3]]))
const amountOf = (lines: Line[], key: string) => {
  const item = list(lines).find((i) => i.key === key)
  return item ? formatAmounts(item.amounts) : undefined
}

describe('citrus in the shopping list', () => {
  it('turns juice and zest into whole lemons, taking the zest from lemons bought for other uses', () => {
    const lines = [
      line('a', 0, '2 citroner', 'citron'),
      line('b', 0, '1 citron, saften', 'citronsaft'),
      line('c', 0, '1½ spsk revet citronskal', 'citronskal'),
    ]
    const items = list(lines)
    expect(items.map((i) => i.name)).toEqual(['citroner'])
    expect(formatAmounts(items[0].amounts)).toBe('3 stk')
    expect(items[0].days).toEqual([1, 2, 3])
    expect(items[0].lines).toHaveLength(3)
  })
  it('counts spoons of lime juice as limes', () => {
    expect(amountOf([line('a', 0, '3 spsk limesaft', 'limesaft')], 'lime')).toBe('2 stk')
  })
  it('keeps a carton of orange juice as its own item', () => {
    const lines = [line('a', 0, '4 dl appelsinsaft', 'appelsinsaft'), line('b', 0, '1 appelsin', 'appelsin')]
    expect(amountOf(lines, 'appelsinsaft')).toBe('4 dl')
    expect(amountOf(lines, 'appelsin')).toBe('1 stk')
  })
  it('lists lemon without a number when no recipe gives one', () => {
    const items = list([line('a', 0, 'citronsaft', 'citronsaft')])
    expect(items.map((i) => i.name)).toEqual(['citroner'])
    expect(items[0].amounts).toEqual([{ qty: null, unit: null }])
  })
  it('cannot take zest from sliced lemons', () => {
    const lines = [line('a', 0, '8 citronskiver', 'citronskive'), line('b', 0, '1 spsk citronskal', 'citronskal')]
    expect(amountOf(lines, 'citron')).toBe('2 stk')
  })
})
