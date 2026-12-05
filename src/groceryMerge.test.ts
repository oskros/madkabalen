import { describe, expect, it } from 'vitest'
import { buildList, combineMeasures, formatAmounts, type Line } from './grocery'

const line = (recipe_id: string, i: number, raw: string, name: string): Line => ({
  recipe_id, ingredient_index: i, raw, name, category: 'dairy',
  parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
})
const list = (lines: Line[]) => buildList(lines, 4, new Map([['a', 1], ['b', 2]]))

describe('products bought as one', () => {
  it('buys whipping cream for both cream and cooking cream', () => {
    const items = list([line('a', 0, '1½ dl fløde', 'fløde'), line('b', 0, '1½ dl madlavningsfløde', 'madlavningsfløde')])
    expect(items.map((i) => i.name)).toEqual(['piskefløde'])
    expect(formatAmounts(items[0].amounts)).toBe('3 dl')
    expect(items[0].days).toEqual([1, 2])
  })
  it('stays with cooking cream when no recipe needs whipping cream', () => {
    const items = list([line('a', 0, '2 dl madlavningsfløde', 'madlavningsfløde'), line('b', 0, '250 ml madlavningsfløde', 'madlavningsfløde')])
    expect(items.map((i) => i.name)).toEqual(['madlavningsfløde'])
    expect(formatAmounts(items[0].amounts)).toBe('4½ dl')
  })
  it('treats every kind of cow milk as milk', () => {
    const items = list([line('a', 0, '5 dl sødmælk', 'sødmælk'), line('b', 0, '1 l letmælk', 'letmælk')])
    expect(items.map((i) => i.name)).toEqual(['mælk'])
    expect(formatAmounts(items[0].amounts)).toBe('1½ l')
  })
})

describe('combineMeasures', () => {
  it('adds grams and kilos together', () => {
    expect(combineMeasures([{ qty: 600, unit: 'g' }, { qty: 0.75, unit: 'kg' }])).toEqual([{ qty: 1.35, unit: 'kg' }])
  })
  it('leaves a single measure and other units alone', () => {
    expect(combineMeasures([{ qty: 500, unit: 'ml' }, { qty: 2, unit: 'stk' }])).toEqual([{ qty: 500, unit: 'ml' }, { qty: 2, unit: 'stk' }])
  })
})

describe('water and spoons', () => {
  it('never puts tap water on the list', () => {
    const items = list([line('a', 0, '4 dl vand', 'vand'), line('a', 1, '2 dl kogende vand', 'kogende vand'), line('b', 0, '1 l danskvand', 'danskvand')])
    expect(items.map((i) => i.name)).toEqual(['danskvand'])
  })
  it('folds spoons into dl when the item is also measured in dl', () => {
    expect(combineMeasures([{ qty: 8.5, unit: 'spsk' }, { qty: 1, unit: 'dl' }])).toEqual([{ qty: 2.275, unit: 'dl' }])
    expect(combineMeasures([{ qty: 2, unit: 'spsk' }, { qty: 1, unit: 'tsk' }])).toEqual([{ qty: 2, unit: 'spsk' }, { qty: 1, unit: 'tsk' }])
  })
})

describe('whole roasts', () => {
  const meat = (raw: string, name: string): Line => ({ ...line('a', 0, raw, name), category: 'meat', recipe_servings: '2' })
  it('keeps one roast for a household bigger than the recipe', () => {
    const items = buildList([meat('1 ribbensteg, nok til 2 dage', 'ribbensteg')], 3, new Map([['a', 1]]))
    expect(formatAmounts(items[0].amounts)).toBe('1')
  })
  it('still scales pieces like drumsticks', () => {
    const items = buildList([meat('4 kyllingekøller', 'kyllingekølle')], 3, new Map([['a', 1]]))
    expect(formatAmounts(items[0].amounts)).toBe('6')
  })
})
