import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildList, formatAmounts, parseLine, scaleAmount, setModifierWords, splitAmount } from './grocery'
import { line, MODIFIER_WORDS } from './testFixtures'

describe('a unit after a size word', () => {
  beforeAll(() => setModifierWords(MODIFIER_WORDS))
  afterAll(() => setModifierWords([]))

  it('reads the handful, not a count of potatoes', () => {
    expect(parseLine('2 store håndfulde små kartoflerne')).toEqual({ qty: 2, unit: 'håndfuld', item: 'små kartoflerne' })
  })

  it('keeps the size word with the amount on the sheet', () => {
    expect(splitAmount('2 store håndfulde små kartoflerne')).toEqual({ amount: '2 store håndfulde', item: 'små kartoflerne' })
    expect(scaleAmount('2 store håndfulde små kartoflerne', 1.5)).toEqual({ amount: '3 store håndfulde', item: 'små kartoflerne' })
    expect(scaleAmount('1 lille fed hvidløg', 2)).toEqual({ amount: '2 lille fed', item: 'hvidløg' })
  })

  it('reads several modifier words before the unit', () => {
    expect(parseLine('1 meget lille håndfuld strimlet iceberg')).toEqual({ qty: 1, unit: 'håndfuld', item: 'strimlet iceberg' })
  })

  it('leaves a size word that describes the ingredient alone', () => {
    expect(parseLine('2 store løg')).toEqual({ qty: 2, unit: null, item: 'store løg' })
    expect(splitAmount('1 lille rødløg')).toEqual({ amount: '1', item: 'lille rødløg' })
  })

  it('reads a nævefuld as a handful', () => {
    expect(parseLine('1 nævefuld persille')).toEqual({ qty: 1, unit: 'håndfuld', item: 'persille' })
  })

  it('lists a clove and a teaspoon, not a head and a jar', () => {
    const [garlic] = buildList([line('a', 0, '1 lille fed hvidløg', { name: 'hvidløg', category: 'vegetable' })], 4, new Map())
    expect(formatAmounts(garlic.amounts)).toBe('1 fed')
    const [potatoes] = buildList([line('a', 0, '2 store håndfulde små kartoflerne', { name: 'små kartoffel', category: 'vegetable', recipe_servings: '2' })], 3, new Map())
    expect(formatAmounts(potatoes.amounts)).toBe('3 håndfulde')
  })
})
