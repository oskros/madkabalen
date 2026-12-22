import { describe, expect, it } from 'vitest'
import { buildList, formatAmounts, formatQty, parseLine, pickServingVariants, roundQty } from './grocery'
import { isMetaLine, scaleAmount, sentenceCase, splitAmount } from './grocery'
import { LEAD_WORDS, line } from './testFixtures'

describe('sentenceCase', () => {
  it('quiets an all-caps heading and keeps a written one as is', () => {
    expect(sentenceCase('MØRDEJ')).toBe('Mørdej')
    expect(sentenceCase('Mynte Creme')).toBe('Mynte Creme')
    expect(sentenceCase('til servering')).toBe('Til servering')
  })
})

describe('parseLine', () => {
  it('reads quantity, unit and item', () => {
    expect(parseLine('150 g kyllingeinderfileter')).toEqual({ qty: 150, unit: 'g', item: 'kyllingeinderfileter' })
    expect(parseLine('0.5 fed hvidløg')).toEqual({ qty: 0.5, unit: 'fed', item: 'hvidløg' })
    expect(parseLine('1,5 dl fløde')).toEqual({ qty: 1.5, unit: 'dl', item: 'fløde' })
    expect(parseLine('½ citron')).toEqual({ qty: 0.5, unit: null, item: 'citron' })
    expect(parseLine('2-3 gulerødder')).toEqual({ qty: 3, unit: null, item: 'gulerødder' })
    expect(parseLine('Salt og peber')).toEqual({ qty: null, unit: null, item: 'Salt og peber' })
    expect(parseLine('2 strimler forårsløg')).toEqual({ qty: 2, unit: 'strimmel', item: 'forårsløg' })
    expect(scaleAmount('2 strimler forårsløg', 0.5)).toEqual({ amount: '1 strimmel', item: 'forårsløg' })
    expect(scaleAmount('1 strimmel citronskal', 2)).toEqual({ amount: '2 strimler', item: 'citronskal' })
  })

  it('keeps the unit when it has a dot or comma after it', () => {
    expect(parseLine('100 g. frisk spinat')).toEqual({ qty: 100, unit: 'g', item: 'frisk spinat' })
    expect(parseLine('2 dl. hvidvin')).toEqual({ qty: 2, unit: 'dl', item: 'hvidvin' })
    expect(parseLine('400 ml. kokosmælk')).toEqual({ qty: 400, unit: 'ml', item: 'kokosmælk' })
    expect(parseLine('500 g, i tern, tomater')).toEqual({ qty: 500, unit: 'g', item: 'i tern, tomater' })
    expect(parseLine('125 gr. sukker')).toEqual({ qty: 125, unit: 'g', item: 'sukker' })
  })

  it('reads slash fractions', () => {
    expect(parseLine('1/2 dl eddike')).toEqual({ qty: 0.5, unit: 'dl', item: 'eddike' })
    expect(parseLine('1/4 tsk. salt')).toEqual({ qty: 0.25, unit: 'tsk', item: 'salt' })
    expect(parseLine('1/3 agurk')).toEqual({ qty: 1 / 3, unit: null, item: 'agurk' })
  })

  it('reads the pack a recipe counts in', () => {
    expect(parseLine('1 bakke hakket oksekød')).toEqual({ qty: 1, unit: 'bakke', item: 'hakket oksekød' })
    expect(parseLine('2 poser spinat')).toEqual({ qty: 2, unit: 'pose', item: 'spinat' })
    expect(parseLine('1 glas kapers')).toEqual({ qty: 1, unit: 'glas', item: 'kapers' })
    expect(parseLine('1 flaske rødvin')).toEqual({ qty: 1, unit: 'flaske', item: 'rødvin' })
    expect(parseLine('1 tube tomatpuré')).toEqual({ qty: 1, unit: 'tube', item: 'tomatpuré' })
  })

  it('reads a pinch however the recipe spells it', () => {
    expect(parseLine('1 knsp. salt')).toEqual({ qty: 1, unit: 'knivspids', item: 'salt' })
    expect(parseLine('1 knsp cayennepeber')).toEqual({ qty: 1, unit: 'knivspids', item: 'cayennepeber' })
    expect(parseLine('2 knivspidser tørret ingefær')).toEqual({ qty: 2, unit: 'knivspids', item: 'tørret ingefær' })
  })
})

describe('pickServingVariants', () => {
  it('keeps only the variant for the chosen number of people', () => {
    const lines = ['130 g mørksej', '260 g mørksej', '390 g mørksej', '520 g mørksej', '1 citron'].map((raw) => ({ raw }))
    expect(pickServingVariants(lines, 2).map((l) => l.raw)).toEqual(['260 g mørksej', '1 citron'])
  })

  it('leaves normal recipes alone', () => {
    const lines = ['1 løg', '2 fed hvidløg', '1 løg'].map((raw) => ({ raw }))
    expect(pickServingVariants(lines, 2)).toHaveLength(3)
  })
})

describe('rounding and formatting', () => {
  it('rounds to amounts you can buy', () => {
    expect(roundQty(137, 'g')).toBe(150)
    expect(roundQty(1.2, null)).toBe(2)
    expect(roundQty(1.2, 'dl')).toBe(1.5)
  })
  it('writes Danish numbers', () => {
    expect(formatQty(1.5)).toBe('1½')
    expect(formatQty(0.25)).toBe('¼')
    expect(formatQty(2.4)).toBe('2,4')
  })
})

describe('buildList', () => {
  it('scales to the household and merges across days', () => {
    const lines = [
      line('a', 0, '400 g løg', { name: 'løg', category: 'vegetable' }),
      line('b', 0, '200 g løg', { name: 'løg', category: 'vegetable', recipe_servings: '2' }),
    ]
    const list = buildList(lines, 2, new Map([['a', 1], ['b', 3]]))
    expect(list).toHaveLength(1)
    expect(formatAmounts(list[0].amounts)).toBe('400 g')
    expect(list[0].days).toEqual([1, 3])
  })

  it('uses the right variant and does not scale it again', () => {
    const lines = ['130 g mørksej', '260 g mørksej', '390 g mørksej', '520 g mørksej'].map((raw, i) =>
      line('a', i, raw, { name: 'mørksej', category: 'fish' }),
    )
    const list = buildList(lines, 2, new Map([['a', 1]]))
    expect(formatAmounts(list[0].amounts)).toBe('300 g')
  })

  it('counts herbs bought in pots by the pot', () => {
    const [basil] = buildList([line('a', 0, '0.5 potte frisk basilikum', { name: 'basilikum', category: 'vegetable' })], 4, new Map())
    expect(formatAmounts(basil.amounts)).toBe('1 potte')
    expect(formatAmounts(buildList([line('a', 0, '3 potter basilikum', { name: 'basilikum' })], 4, new Map())[0].amounts)).toBe('3 potter')
  })

  it('keeps different units side by side', () => {
    const lines = [line('a', 0, '2 stk citrongræs', { name: 'citrongræs' }), line('a', 1, '100 g citrongræs', { name: 'citrongræs' })]
    expect(formatAmounts(buildList(lines, 4, new Map())[0].amounts)).toBe('2 stk + 100 g')
  })

  it('shows grams for lines written as g.', () => {
    const lines = [line('a', 0, '100 g. frisk spinat', { name: 'spinat' }), line('b', 0, '150 g. mascarpone', { name: 'mascarpone' })]
    expect(buildList(lines, 4, new Map()).map((i) => [i.name, formatAmounts(i.amounts)])).toEqual([
      ['mascarpone', '150 g'],
      ['spinat', '100 g'],
    ])
  })
})

describe('messy recipe data', () => {
  it('treats 0 people as unknown instead of dividing by zero', () => {
    const items = buildList([line('r', 0, '2 stk løg', { recipe_servings: '0' })], 2, new Map())
    expect(formatAmounts(items[0].amounts)).toBe('1 stk')
  })
  it('drops zero amounts and link lines', () => {
    const items = buildList(
      [line('r', 0, '0  peber'), line('r', 1, 'LÆS MERE: Prøv flere salater, se dem her'), line('r', 2, 'Til dressingen:')],
      2,
      new Map(),
    )
    expect(items.map((i) => [i.name, formatAmounts(i.amounts)])).toEqual([['peber', '']])
  })
})

describe('splitAmount', () => {
  it('splits amount and unit from the ingredient', () => {
    expect(splitAmount('250 g friske lasagneplader')).toEqual({ amount: '250 g', item: 'friske lasagneplader' })
    expect(splitAmount('0.5 dl olivenolie')).toEqual({ amount: '0,5 dl', item: 'olivenolie' })
    expect(splitAmount('1-2 fed hvidløg')).toEqual({ amount: '1-2 fed', item: 'hvidløg' })
    expect(splitAmount('½ citron')).toEqual({ amount: '½', item: 'citron' })
    expect(splitAmount('salt og peber')).toEqual({ amount: '', item: 'salt og peber' })
    expect(splitAmount('4 stk. æg')).toEqual({ amount: '4 stk', item: 'æg' })
    expect(splitAmount('200 G. frisk spinat')).toEqual({ amount: '200 g', item: 'frisk spinat' })
    expect(splitAmount('2 stk . aubergine')).toEqual({ amount: '2 stk', item: 'aubergine' })
    expect(splitAmount('500 g, i tern, tomater')).toEqual({ amount: '500 g', item: 'i tern, tomater' })
    expect(splitAmount('125 gr. sukker')).toEqual({ amount: '125 g', item: 'sukker' })
  })
})

describe('amount words around the number', () => {
  it('reads an approximate amount', () => {
    expect(parseLine('Ca. 200 g ærter', LEAD_WORDS)).toEqual({ qty: 200, unit: 'g', item: 'ærter' })
    expect(parseLine('cirka 2 dl fløde', LEAD_WORDS)).toEqual({ qty: 2, unit: 'dl', item: 'fløde' })
  })
  it('reads the amount past a leading bullet, dash or lead word', () => {
    for (const raw of ['• 3 fed hvidløg', '- 3 fed hvidløg', '* 3 fed hvidløg', 'evt. 3 fed hvidløg', 'Evt 3 fed hvidløg', 'evt., 3 fed hvidløg', 'Evt. ca. 3 fed hvidløg', '\ufeff3 fed\ufeff hvidløg'])
      expect(parseLine(raw, LEAD_WORDS), raw).toEqual({ qty: 3, unit: 'fed', item: 'hvidløg' })
    expect(parseLine('minimum 20 fed hvidløg', LEAD_WORDS)).toMatchObject({ qty: 20, unit: 'fed' })
    expect(parseLine('Gerne 3 spsk. hakket basilikum', LEAD_WORDS)).toMatchObject({ qty: 3, unit: 'spsk' })
    expect(parseLine('evt. 1-2 dl fløde', LEAD_WORDS)).toMatchObject({ qty: 2, unit: 'dl' })
    expect(parseLine('• 1/2 dl ketchup', LEAD_WORDS)).toMatchObject({ qty: 0.5, unit: 'dl' })
    expect(parseLine('evt. ½ tsk salt', LEAD_WORDS)).toMatchObject({ qty: 0.5, unit: 'tsk' })
  })
  it('leaves a line whose lead word is followed by no amount as it is', () => {
    expect(parseLine('evt. salt', LEAD_WORDS)).toEqual({ qty: null, unit: null, item: 'evt. salt' })
    expect(parseLine('- salt og peber', LEAD_WORDS)).toEqual({ qty: null, unit: null, item: '- salt og peber' })
    expect(parseLine('eller 1 bundt asparges', LEAD_WORDS).qty).toBeNull()
  })
  it('keeps the spoon when it is levelled or heaped', () => {
    expect(parseLine('1 strøget spsk. tahin (sesampasta)')).toMatchObject({ qty: 1, unit: 'spsk', item: 'tahin (sesampasta)' })
    expect(parseLine('2 topfyldte tsk bagepulver')).toMatchObject({ qty: 2 })
  })
})

describe('isMetaLine', () => {
  it('flags article metadata mixed into ingredients', () => {
    for (const raw of ['Tid: 25 minutter', 'Antal personer: 4-6.', 'Antal: 16 stk.', 'Energi pr. person: 350 kcal.', 'Fordelt på: protein 22%,', 'TIP: Brug ørred', 'Prøv også:'])
      expect(isMetaLine(raw), raw).toBe(true)
  })
  it('keeps real ingredients and group headings', () => {
    for (const raw of ['Tilbehør: Ris', 'Agurkecreme:', '2 tsk timian', 'Tranebærkompot:'])
      expect(isMetaLine(raw), raw).toBe(false)
  })
})
