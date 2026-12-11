import { describe, expect, it } from 'vitest'
import { buildList, combineMeasures, formatAmounts, roundQty, type Line } from './grocery'
import { factsFor, line as baseLine } from './testFixtures'

const line = (recipe_id: string, i: number, raw: string, name: string) => baseLine(recipe_id, i, raw, { name, category: 'dairy' })
const list = (lines: Line[]) => buildList(lines, 4, new Map([['a', 1], ['b', 2]]))

describe('shopping list names', () => {
  const named = (recipe_id: string, i: number, raw: string, name: string, list_name: string | null): Line => ({ ...line(recipe_id, i, raw, name), list_name })
  it('shows things bought by the piece in the plural, keyed on the ingredient', () => {
    const items = list([named('a', 0, '1 burgerbolle', 'burgerbolle', 'burgerboller'), named('b', 0, '3 burgerboller', 'burgerbolle', 'burgerboller')])
    expect(items.map((i) => [i.key, i.name])).toEqual([['burgerbolle', 'burgerboller']])
    expect(formatAmounts(items[0].amounts)).toBe('4')
  })
  it('keeps the name of things without a plural', () => {
    const items = list([named('a', 0, '2 dl fløde', 'fløde', null), named('a', 1, '200 g spinat', 'spinat', null)])
    expect(items.map((i) => i.name)).toEqual(['piskefløde', 'spinat'])
  })
  it('finds the plural on any line of the ingredient', () => {
    const items = list([line('a', 0, '2 tomater', 'tomat'), named('b', 0, '1 tomat', 'tomat', 'tomater')])
    expect(items.map((i) => [i.key, i.name])).toEqual([['tomat', 'tomater']])
  })
  it('sorts by the name the list shows', () => {
    const items = list([named('a', 0, '2 æbler', 'æble', 'æbler'), named('a', 1, '1 agurk', 'agurk', 'agurker')])
    expect(items.map((i) => i.name)).toEqual(['agurker', 'æbler'])
  })
})

describe('piece counts', () => {
  const amounts = (lines: Line[]) => formatAmounts(list(lines)[0].amounts)
  it('adds a bare count to stk', () => {
    expect(amounts([line('a', 0, '1 løg', 'løg'), line('b', 0, '2 stk løg', 'løg')])).toBe('3 stk')
    expect(amounts([line('a', 0, '2 stk løg', 'løg'), line('b', 0, '1 løg', 'løg')])).toBe('3 stk')
  })
  it('keeps two bare counts bare', () => {
    expect(amounts([line('a', 0, '1 løg', 'løg'), line('b', 0, '2 løg', 'løg')])).toBe('3')
  })
  it('keeps stk and grams apart', () => {
    expect(amounts([line('a', 0, '2 stk løg', 'løg'), line('b', 0, '100 g løg', 'løg')])).toBe('2 stk + 100 g')
  })
})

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
    const items = list([line('a', 0, '4 dl vand', 'vand'), line('a', 1, '2 dl kogende vand', 'vand'), line('a', 2, '1 dl isvand', 'isvand'), line('b', 0, '1 l danskvand', 'danskvand')])
    expect(items.map((i) => i.name)).toEqual(['danskvand'])
  })
  it('folds spoons into dl when the item is also measured in dl', () => {
    expect(combineMeasures([{ qty: 8.5, unit: 'spsk' }, { qty: 1, unit: 'dl' }])).toEqual([{ qty: 2.275, unit: 'dl' }])
  })
})

const amountOf = (lines: Line[], name: string) => {
  const item = list(lines).find((i) => i.name === name)
  return item ? formatAmounts(item.amounts) : undefined
}

describe('spoons without a metric volume', () => {
  it('adds teaspoons to tablespoons', () => {
    const lines = [line('a', 0, '1½ tsk sukker', 'sukker'), line('b', 0, '3 spsk sukker', 'sukker')]
    expect(amountOf(lines, 'sukker')).toBe('3½ spsk')
  })
  it('shows teaspoons when the total is under a tablespoon', () => {
    const [a, more] = combineMeasures([{ qty: 1, unit: 'tsk' }, { qty: 0.25, unit: 'spsk' }])
    expect(more).toBeUndefined()
    expect(a.unit).toBe('tsk')
    expect(a.qty).toBeCloseTo(1.75)
  })
  it('shows a whole tablespoon as tablespoons', () => {
    const [a] = combineMeasures([{ qty: 3, unit: 'tsk' }, { qty: 2, unit: 'spsk' }])
    expect(a.unit).toBe('spsk')
    expect(a.qty).toBeCloseTo(3)
  })
})

describe('spoons next to a pack', () => {
  it('takes a few spoons of tomato paste from the can already on the list', () => {
    const lines = [line('a', 0, '1 dåse tomatpuré', 'tomatpuré'), line('b', 0, '3 tsk tomatpuré', 'tomatpuré')]
    expect(amountOf(lines, 'tomatpuré')).toBe('1 dåse')
  })
  it('buys another can when the spoons add up to a whole can', () => {
    const lines = [line('a', 0, '1 dåse tomatpuré', 'tomatpuré'), line('b', 0, '5 spsk tomatpuré', 'tomatpuré')]
    expect(amountOf(lines, 'tomatpuré')).toBe('2 dåser')
  })
  it('folds spoons into any pack unit', () => {
    expect(combineMeasures([{ qty: 1, unit: 'glas' }, { qty: 2, unit: 'spsk' }, { qty: 1, unit: 'tsk' }], factsFor('kapers'))).toEqual([{ qty: 1, unit: 'glas' }])
  })
  it('leaves spoons alone when two different packs make it unclear', () => {
    expect(combineMeasures([{ qty: 1, unit: 'glas' }, { qty: 1, unit: 'dåse' }, { qty: 2, unit: 'spsk' }], factsFor('x'))).toEqual([
      { qty: 1, unit: 'glas' }, { qty: 1, unit: 'dåse' }, { qty: 2, unit: 'spsk' },
    ])
  })
})

describe('fresh herbs', () => {
  it('counts a handful of parsley as half a bundle', () => {
    const lines = [line('a', 0, '1 håndfuld persille', 'persille'), line('b', 0, '1½ bundt persille', 'persille')]
    expect(amountOf(lines, 'persille')).toBe('2 bundter')
  })
  it('rounds handfuls up to half bundles for every fresh herb', () => {
    for (const herb of ['dild', 'mynte', 'basilikum', 'koriander', 'purløg', 'bredbladet persille']) {
      const [a] = combineMeasures([{ qty: 3, unit: 'håndfuld' }], factsFor(herb))
      expect(a.unit).toBe('bundt')
      expect(roundQty(a.qty!, a.unit)).toBe(1.5)
    }
  })
  it('takes chopped spoonfuls from the bundle', () => {
    const lines = [line('a', 0, '1 bundt dild', 'dild'), line('b', 0, '2 spsk hakket dild', 'dild')]
    expect(amountOf(lines, 'dild')).toBe('1 bundt')
  })
  it('buys stems and leaves as part of a bundle when another recipe uses the herb by the spoon', () => {
    expect(amountOf([line('a', 0, '1 spsk hakket dild', 'dild'), line('b', 0, '4 stilke dild', 'dild')], 'dild')).toBe('½ bundt')
    expect(amountOf([line('a', 0, '1 tsk basilikum', 'basilikum'), line('b', 0, '5 blade basilikum', 'basilikum')], 'basilikum')).toBe('½ bundt')
  })
  it('leaves counted stems alone when nothing else needs the herb', () => {
    expect(amountOf([line('a', 0, '4 stilke dild', 'dild')], 'dild')).toBe('4 stilke')
  })
  it('leaves handfuls of other things alone', () => {
    expect(combineMeasures([{ qty: 1, unit: 'håndfuld' }], factsFor('spinat'))).toEqual([{ qty: 1, unit: 'håndfuld' }])
    expect(combineMeasures([{ qty: 1, unit: 'håndfuld' }], factsFor('tørret timian'))).toEqual([{ qty: 1, unit: 'håndfuld' }])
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

describe('lines naming two ingredients', () => {
  const salt = (i: number, raw: string, qty: number | null): Line => ({ ...line('a', i, raw, 'salt'), category: 'spice', parsed_item: 'salt', parsed_quantity: qty, parsed_unit: qty ? 'tsk' : null })
  const pepper = (i: number, raw: string): Line => ({ ...line('a', i, raw, 'peber'), category: 'spice', parsed_item: 'peber', extra: true })
  it('lists the other ingredient too, without an amount', () => {
    const items = list([salt(0, '1 tsk salt og peber', 1), pepper(0, '1 tsk salt og peber')])
    expect(items.map((i) => [i.key, formatAmounts(i.amounts)])).toEqual([['peber', ''], ['salt', '1 tsk']])
  })
  it('follows its line when a recipe lists one line per serving count', () => {
    const lines = [1, 2, 3].flatMap((n, i) => [salt(i, `${n} tsk salt og peber`, n), pepper(i, `${n} tsk salt og peber`)])
    const items = buildList(lines, 2, new Map([['a', 1]]))
    expect(items.map((i) => [i.key, formatAmounts(i.amounts), i.lines])).toEqual([
      ['peber', '', ['2 tsk salt og peber']], ['salt', '2 tsk', ['2 tsk salt og peber']],
    ])
  })
})
