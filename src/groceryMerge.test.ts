import { describe, expect, it } from 'vitest'
import { buildList, combineMeasures, formatAmounts, type Line } from './grocery'
import { factsFor, LEAD_WORDS, line as baseLine } from './testFixtures'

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
  it('adds stk and grams up in the unit the ingredient is bought in', () => {
    expect(amounts([line('a', 0, '2 stk løg', 'løg'), line('b', 0, '100 g løg', 'løg')])).toBe('3 stk')
    expect(amounts([line('a', 0, '3 gulerødder', 'gulerod'), line('b', 0, '600 g gulerødder', 'gulerod')])).toBe('900 g')
  })
  it('adds spoons and grams up by what a spoonful weighs', () => {
    expect(amounts([line('a', 0, '1 spsk smør', 'smør'), line('b', 0, '20 g smør', 'smør')])).toBe('35 g')
    expect(amounts([line('a', 0, '2 dl hvedemel', 'hvedemel'), line('b', 0, '300 g hvedemel', 'hvedemel')])).toBe('450 g')
  })
  it('counts a bare number of garlic as cloves and a stk as a whole head', () => {
    expect(amounts([line('a', 0, '2 hvidløg', 'hvidløg'), line('b', 0, '4 fed hvidløg', 'hvidløg')])).toBe('6 fed')
    expect(amounts([line('a', 0, '2 hvidløg', 'hvidløg')])).toBe('2 fed')
    expect(amounts([line('a', 0, '1 stk hvidløg', 'hvidløg'), line('b', 0, '2 fed hvidløg', 'hvidløg')])).toBe('12 fed')
    expect(amounts([line('a', 0, '4 fed hvidløg', 'hvidløg')])).toBe('4 fed')
  })
  it('counts the clove a size word names as a clove', () => {
    expect(amounts([line('a', 0, '12 hele hvidløgsfed (kan udelades)', 'hvidløg')])).toBe('12 fed')
    expect(amounts([line('a', 0, '3 stk. hele fed hvidløg', 'hvidløg')])).toBe('3 fed')
  })
  it('reads the amount of a line opening with a bullet, dash or lead word', () => {
    const lines = [line('a', 0, '• 3 fed hvidløg', 'hvidløg'), line('a', 1, 'evt. 2 fed hvidløg', 'hvidløg'), line('b', 0, 'minimum 20 fed hvidløg', 'hvidløg')]
    expect(formatAmounts(buildList(lines, 4, new Map([['a', 1], ['b', 2]]), undefined, LEAD_WORDS)[0].amounts)).toBe('25 fed')
  })
  it('counts a whole garlic as a head', () => {
    expect(amounts([line('a', 0, '1 helt hvidløg', 'hvidløg'), line('b', 0, '2 hvidløg', 'hvidløg')])).toBe('12 fed')
    expect(amounts([line('a', 0, '1 knold hvidløg', 'hvidløg')])).toBe('1 stk')
    expect(amounts([line('a', 0, '2 hele hvidløg, flækket igennem', 'hvidløg')])).toBe('2 stk')
    expect(amounts([line('a', 0, '1 stk hvidløg', 'hvidløg'), line('b', 0, '2 hvidløg', 'hvidløg')])).toBe('12 fed')
    expect(amounts([line('a', 0, '1 helt hvidløg (ikke bare et fed)', 'hvidløg')])).toBe('1 stk')
  })
  it('counts more than one stk of garlic on a line as cloves, unless the line says whole', () => {
    expect(amounts([line('a', 0, '4 stk. hvidløg, revet', 'hvidløg')])).toBe('4 fed')
    expect(amounts([line('a', 0, '2 stk. hele hvidløg', 'hvidløg')])).toBe('2 stk')
    expect(amounts([line('a', 0, '1 stk. lille fed hvidløg', 'hvidløg')])).toBe('1 fed')
    expect(amounts([line('a', 0, '1 stk hvidløg', 'hvidløg'), line('b', 0, '2 stk hvidløg', 'hvidløg')])).toBe('12 fed')
  })
  it('reads fed after size and preparation words and in the compound words as cloves', () => {
    expect(amounts([line('a', 0, '5 revet fed hvidløg', 'hvidløg')])).toBe('5 fed')
    expect(amounts([line('a', 0, '2 store fed hvidløg, hakket', 'hvidløg')])).toBe('2 fed')
    expect(amounts([line('a', 0, '4 stk revet fed hvidløg', 'hvidløg')])).toBe('4 fed')
    expect(amounts([line('a', 0, '4 hvidløgsfed', 'hvidløg')])).toBe('4 fed')
    expect(amounts([line('a', 0, '6 fedhvidløg', 'hvidløg')])).toBe('6 fed')
    expect(amounts([line('a', 0, '5 revet fed hvidløg', 'hvidløg'), line('b', 0, '1 stk hvidløg', 'hvidløg')])).toBe('15 fed')
  })
  it('counts the form a count word names, in the first words before a comma or number', () => {
    const shop = { ...factsFor('spidskål')!, count_words: { blad: 'blad', blade: 'blad', spidskålsblade: 'blad' } }
    const leaf = (raw: string) => baseLine('a', 0, raw, { name: 'spidskål', category: 'vegetable', shop })
    expect(amounts([leaf('6 spidskålsblade')])).toBe('6 blad')
    expect(amounts([leaf('1 spidskål, 2 blade pr. person')])).toBe('1')
    const stored = { ...leaf('4 blad spidskål'), parsed_item: 'blad spidskål', parsed_quantity: 4, parsed_unit: null, quantity_basis: 'total' }
    expect(amounts([stored])).toBe('4 blad')
  })
  it('reads the size of a stk count on the line before scaling it to the household', () => {
    const lines = [{ ...line('a', 0, '1 stk hvidløg', 'hvidløg'), recipe_servings: '2' }]
    expect(formatAmounts(list(lines)[0].amounts)).toBe('2 stk')
  })
  it('takes a stored reading of a line as it is', () => {
    const stored = { ...line('a', 0, '2 stk hvidløg', 'hvidløg'), parsed_item: 'hvidløg', parsed_quantity: 2, parsed_unit: 'stk', quantity_basis: 'total' }
    expect(formatAmounts(list([stored])[0].amounts)).toBe('2 stk')
  })
  it('leaves amounts alone for a buy unit the app does not know', () => {
    const facts = { ...factsFor('hvidløg')!, buy_unit: 'net' as never }
    expect(combineMeasures([{ qty: 2, unit: null }, { qty: 4, unit: 'fed' }], facts)).toEqual([{ qty: 2, unit: null }, { qty: 4, unit: 'fed' }])
  })
  it('adds grams to a liquid bought by the dl', () => {
    expect(amounts([line('a', 0, '2 dl mælk', 'mælk'), line('b', 0, '100 g mælk', 'mælk')])).toBe('3 dl')
  })
  it('keeps stk and grams apart when the weight of a piece is not known', () => {
    expect(amounts([line('a', 0, '2 stk citrongræs', 'citrongræs'), line('b', 0, '100 g citrongræs', 'citrongræs')])).toBe('2 stk + 100 g')
    expect(amounts([line('a', 0, '1 stk smør', 'smør'), line('b', 0, '20 g smør', 'smør')])).toBe('1 stk + 20 g')
  })
  it('leaves a single unit as the recipe wrote it', () => {
    expect(amounts([line('a', 0, '3 gulerødder', 'gulerod')])).toBe('3')
    expect(amounts([line('a', 0, '2 spsk smør', 'smør')])).toBe('2 spsk')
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
  it('counts a handful of parsley as part of a bundle', () => {
    const lines = [line('a', 0, '1 håndfuld persille', 'persille'), line('b', 0, '1½ bundt persille', 'persille')]
    expect(amountOf(lines, 'persille')).toBe('2 bundter')
  })
  it('buys whole bundles or pots of every fresh herb', () => {
    for (const [herb, unit] of [['dild', 'bundt'], ['mynte', 'bundt'], ['koriander', 'bundt'], ['purløg', 'bundt'], ['basilikum', 'potte']]) {
      expect(combineMeasures([{ qty: 2, unit: 'håndfuld' }], factsFor(herb))).toEqual([{ qty: 1, unit }])
    }
    expect(combineMeasures([{ qty: 6, unit: 'håndfuld' }], factsFor('dild'))).toEqual([{ qty: 2, unit: 'bundt' }])
  })
  it('buys another pack only when the need goes past what the leftovers of the last pack cover', () => {
    expect(amountOf([line('a', 0, '45 g basilikum', 'basilikum')], 'basilikum')).toBe('1 potte')
    expect(amountOf([line('a', 0, '1 potte basilikum', 'basilikum'), line('b', 0, '8 g basilikum', 'basilikum')], 'basilikum')).toBe('1 potte')
    expect(amountOf([line('a', 0, '1 potte basilikum', 'basilikum'), line('b', 0, '20 g basilikum', 'basilikum')], 'basilikum')).toBe('2 potter')
    for (const [need, buy] of [[1.2, 1], [1.3, 2], [2.2, 2], [6, 6]]) {
      expect(combineMeasures([{ qty: need, unit: 'bundt' }], factsFor('persille'))).toEqual([{ qty: buy, unit: 'bundt' }])
    }
    expect(combineMeasures([{ qty: 1.1, unit: 'bundt' }], { ...factsFor('persille')!, pack_margin: 0 })).toEqual([{ qty: 2, unit: 'bundt' }])
  })
  it('buys a bundle for a spoonful of a fresh herb', () => {
    expect(amountOf([line('a', 0, '½ tsk frisk rosmarin, hakket', 'frisk rosmarin')], 'frisk rosmarin')).toBe('1 bundt')
  })
  it('buys a pot of basil for a recipe asking for a bundle', () => {
    expect(amountOf([line('a', 0, '1 bundt basilikum', 'basilikum')], 'basilikum')).toBe('1 potte')
  })
  it('takes chopped spoonfuls from the bundle', () => {
    const lines = [line('a', 0, '1 bundt dild', 'dild'), line('b', 0, '2 spsk hakket dild', 'dild')]
    expect(amountOf(lines, 'dild')).toBe('1 bundt')
  })
  it('buys stems and leaves as part of a bundle when another recipe uses the herb by the spoon', () => {
    expect(amountOf([line('a', 0, '1 spsk hakket dild', 'dild'), line('b', 0, '4 stilke dild', 'dild')], 'dild')).toBe('1 bundt')
    expect(amountOf([line('a', 0, '1 tsk basilikum', 'basilikum'), line('b', 0, '5 blade basilikum', 'basilikum')], 'basilikum')).toBe('1 potte')
  })
  it('buys counted stems as a bundle', () => {
    expect(amountOf([line('a', 0, '4 stilke dild', 'dild')], 'dild')).toBe('1 bundt')
    expect(amountOf([line('a', 0, '3 strimler forårsløg', 'forårsløg')], 'forårsløg')).toBe('1 bundt')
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

describe('amounts for each person', () => {
  it('buys a line read per person for every serving cooked, also without a parsed amount', () => {
    const each = baseLine('a', 0, '200 g laks pr. person', { name: 'laks', category: 'fish', quantity_basis: 'per_serving', recipe_servings: '4' })
    const total = baseLine('b', 0, '200 g laks', { name: 'laks', category: 'fish', recipe_servings: '4' })
    expect(formatAmounts(buildList([each], 2, new Map([['a', 1]]))[0].amounts)).toBe('400 g')
    expect(formatAmounts(buildList([total], 2, new Map([['b', 1]]))[0].amounts)).toBe('100 g')
  })
})
