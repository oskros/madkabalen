import { describe, expect, it } from 'vitest'
import { buildList, formatAmounts, type Line } from './grocery'
import { factsFor, line as baseLine } from './testFixtures'
import type { ShopFacts } from '../supabase/functions/_shared/listKey'

const line = (recipe_id: string, i: number, raw: string, name: string) => baseLine(recipe_id, i, raw, { name, category: 'fruit' })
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

describe('citrus lines that name the fruit after the part', () => {
  const NEW_FACTS: Record<string, Partial<ShopFacts>> = {
    grapefrugt: { plural: 'grapefrugter', juice_tbsp: 10, zest_tbsp: 3, slices: 12, juice_bottled: true },
    clementin: { plural: 'clementiner', juice_tbsp: 2, zest_tbsp: 0.5, slices: 8, juice_bottled: false },
    grapefrugtsaft: { buy_as: 'grapefrugt', citrus_part: 'juice' },
    clementinsaft: { buy_as: 'clementin', citrus_part: 'juice' },
    'grøn citron': { buy_as: 'lime', citrus_part: 'whole' },
  }
  const factsOf = (name: string | null | undefined): ShopFacts | null =>
    name && NEW_FACTS[name] ? { ...factsFor('lime')!, buy_as: null, plural: null, juice_tbsp: null, zest_tbsp: null, slices: null, ...NEW_FACTS[name] } : factsFor(name)
  const counted = (recipe: string, i: number, raw: string, name: string, qty: number | null) => {
    const shop = factsOf(name)
    return baseLine(recipe, i, raw, { name, category: 'fruit', parsed_item: raw, parsed_quantity: qty, quantity_basis: 'unknown', shop, buy: factsOf(shop?.buy_as) })
  }
  const line = (recipe: string, i: number, raw: string, name: string) => {
    const shop = factsOf(name)
    return baseLine(recipe, i, raw, { name, category: 'fruit', shop, buy: factsOf(shop?.buy_as) })
  }
  it('counts the fruit in "saft af 1 citron" and shares it with the zest', () => {
    const lines = [counted('a', 0, 'saft af 1 citron', 'citronsaft', 1), counted('a', 1, 'skal af 1 citron', 'citronskal', 1)]
    expect(amountOf(lines, 'citron')).toBe('1 stk')
  })
  it('turns spoons of "citron, saft" into lemons', () => {
    expect(amountOf([line('a', 0, '2 spsk. citron, saft', 'citronsaft')], 'citron')).toBe('1 stk')
  })
  it('counts grapefruit, clementines and green lemons as their fruit', () => {
    const lines = [
      counted('a', 0, 'saft af 1 grapefrugt', 'grapefrugtsaft', 1),
      counted('b', 0, 'saft af 3 klementiner', 'clementinsaft', 3),
      line('c', 0, '2 grønne citroner', 'grøn citron'),
      line('c', 1, '1 lime', 'lime'),
    ]
    expect(list(lines).map((i) => `${i.name} ${formatAmounts(i.amounts)}`)).toEqual(['clementiner 3 stk', 'grapefrugter 1 stk', 'limefrugter 3 stk'])
  })
  it('adds nothing for a few drops of juice', () => {
    const lines = [counted('a', 0, '2 dråber citronsaft', 'citronsaft', null), line('b', 0, '1 citron', 'citron')]
    expect(amountOf(lines, 'citron')).toBe('1 stk')
  })
})
