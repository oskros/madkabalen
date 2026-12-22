import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildList, formatAmounts, parseLine, scaleAmount, setModifierWords, sheetAmount, splitAmount } from './grocery'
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

  const potatoes = (over = {}) => line('a', 0, '2 store håndfulde små kartoflerne', { name: 'små kartoffel', category: 'vegetable', recipe_servings: '2', grams: 320, ...over })

  it('shows a scaled handful as its stored weight, and keeps the words without one', () => {
    expect(sheetAmount('2 store håndfulde små kartoflerne', potatoes(), 3, 2)).toEqual({ amount: '480 g', item: 'små kartoflerne' })
    expect(sheetAmount('2 store håndfulde små kartoflerne', potatoes({ grams: null }), 3, 2)).toEqual({ amount: '3 store håndfulde', item: 'små kartoflerne' })
    const chervil = line('a', 10705, '1 Lille håndfuld kørvel', { name: 'kørvel', category: 'vegetable', recipe_servings: '2', grams: 15, scale: 2 / 3 })
    expect(sheetAmount('1 Lille håndfuld kørvel', chervil, 3, 2)?.amount).toBe('15 g')
  })

  it('keeps precise measures in their own words when the line has a weight', () => {
    const oil = line('a', 1, '2 spsk olivenolie', { name: 'olivenolie', category: 'pantry', recipe_servings: '2', grams: 28 })
    expect(sheetAmount('2 spsk olivenolie', oil, 3, 2)?.amount).toBe('3 spsk')
  })

  it('lists a weighed handful in grams', () => {
    const [item] = buildList([potatoes()], 3, new Map())
    expect(formatAmounts(item.amounts)).toBe('500 g')
  })
})
