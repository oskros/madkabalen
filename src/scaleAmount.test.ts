import { describe, expect, it } from 'vitest'
import { pickServingVariants, scaleAmount } from './grocery'
import { LEAD_WORDS } from './testFixtures'

const at = (raw: string, factor: number) => scaleAmount(raw, factor)

describe('scaleAmount', () => {
  it('rounds grams as the shopping list does', () => {
    expect(at('500 g hakket oksekød', 0.8125)).toEqual({ amount: '450 g', item: 'hakket oksekød' })
    expect(at('125 gr. sukker', 1.5)).toEqual({ amount: '200 g', item: 'sukker' })
    expect(at('4 g gær', 0.75)).toEqual({ amount: '3 g', item: 'gær' })
    expect(at('1 kg kartofler', 1.5)).toEqual({ amount: '1½ kg', item: 'kartofler' })
  })

  it('keeps cans, eggs and pieces whole', () => {
    expect(at('1 dåse hakkede tomater', 0.8125)).toEqual({ amount: '1 dåse', item: 'hakkede tomater' })
    expect(at('1 dåse hakkede tomater', 1.5)).toEqual({ amount: '2 dåser', item: 'hakkede tomater' })
    expect(at('3 æg', 0.75)).toEqual({ amount: '3', item: 'æg' })
    expect(at('3 æg', 1.5)).toEqual({ amount: '5', item: 'æg' })
    expect(at('2 stk. peberfrugter', 1.5)).toEqual({ amount: '3 stk', item: 'peberfrugter' })
  })

  it('rounds pieces up to whole, as the list does', () => {
    expect(at('½ citron', 0.75)).toEqual({ amount: '1', item: 'citron' })
    expect(at('0,5 løg', 1.5)).toEqual({ amount: '1', item: 'løg' })
    expect(at('1½ løg', 1.5)).toEqual({ amount: '3', item: 'løg' })
  })

  it('reads fractions and decimals', () => {
    expect(at('½ tsk salt', 2)).toEqual({ amount: '1 tsk', item: 'salt' })
    expect(at('0,5 dl fløde', 1.5)).toEqual({ amount: '1 dl', item: 'fløde' })
    expect(at('1.5 dl mælk', 2)).toEqual({ amount: '3 dl', item: 'mælk' })
    expect(at('1/2 tsk spidskommen', 3)).toEqual({ amount: '1½ tsk', item: 'spidskommen' })
  })

  it('scales both ends of a range', () => {
    expect(at('2-3 gulerødder', 1.5)).toEqual({ amount: '3-5', item: 'gulerødder' })
    expect(at('1-2 spsk olie', 0.75)).toEqual({ amount: '1-1½ spsk', item: 'olie' })
    expect(at('1-1 fed hvidløg', 2)).toEqual({ amount: '2 fed', item: 'hvidløg' })
  })

  it('rounds spoons and dl to halves and cloves to whole', () => {
    expect(at('2 spsk olivenolie', 0.8125)).toEqual({ amount: '2 spsk', item: 'olivenolie' })
    expect(at('1 tsk spidskommen', 0.75)).toEqual({ amount: '1 tsk', item: 'spidskommen' })
    expect(at('2 fed hvidløg', 0.8125)).toEqual({ amount: '2 fed', item: 'hvidløg' })
    expect(at('3 fed hvidløg', 1.5)).toEqual({ amount: '5 fed', item: 'hvidløg' })
    expect(at('2 dl fløde', 1.5)).toEqual({ amount: '3 dl', item: 'fløde' })
  })

  it('leaves lines it cannot scale safely', () => {
    expect(at('Salt og peber', 2)).toBeNull()
    expect(at('1 knivspids salt', 2)).toBeNull()
    expect(at('1.000 g mel', 2)).toBeNull()
    expect(at('evt. 2 fed hvidløg', 2)).toBeNull()
    expect(at('200g smør', 2)).toBeNull()
  })

  it('drops the "ca." it reads past, as the unscaled sheet does', () => {
    expect(at('ca. 300 g kylling', 2)).toEqual({ amount: '600 g', item: 'kylling' })
  })
})

describe('variant recipes', () => {
  it('pick the household variant and keep its amount', () => {
    const lines = ['200 g pasta', '400 g pasta', '600 g pasta', '1 løg'].map((raw) => ({ raw }))
    const picked = pickServingVariants(lines, 3, LEAD_WORDS)
    expect(picked.map((l) => l.raw)).toEqual(['600 g pasta', '1 løg'])
  })
})
