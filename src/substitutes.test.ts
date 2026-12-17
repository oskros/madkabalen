import { describe, expect, it, vi } from 'vitest'
import { buildRows } from './shoppingLists'
import { boughtTotal, indexSubstitutes, swapPatches, swapsFor, swapTotal } from './substitutes'
import { setShopFacts } from './shopFacts'
import { listItem } from './testFixtures'
import { substitutesText } from '../supabase/functions/chat/apptools'

vi.mock('./api', () => ({}))

const ONE_TO_ONE = { ratio: null, from_units: null, to_unit: null }
const SUBS = indexSubstitutes([
  { ingredient: 'parmesan', substitute: 'pecorino', name: 'pecorino', list_name: 'pecorino', note: 'Fåremælk; saltere og skarpere, så smag til med salt.', ...ONE_TO_ONE },
  { ingredient: 'parmesan', substitute: 'grana padano', name: 'grana padano', list_name: 'grana padano', note: null, ...ONE_TO_ONE },
  { ingredient: 'gær', substitute: 'tørgær', name: 'tørgær', list_name: 'tørgær', note: null, ratio: 0.24, from_units: ['g'], to_unit: null },
  { ingredient: 'vaniljestang', substitute: 'vaniljepulver', name: 'vaniljepulver', list_name: 'vaniljepulver', note: null, ratio: 0.5, from_units: ['stk'], to_unit: 'tsk' },
])

const parmesan = (over = {}) => listItem({ id: 'a', key: 'parmesan', name: 'parmesan', qty: 50, unit: 'g', plan_id: 'p1', recipe_id: 'r1', ...over })

describe('swapsFor', () => {
  it('offers the substitutes of an open line', () => {
    const [row] = buildRows([parmesan()], true)
    expect(swapsFor(row, SUBS)).toEqual({
      current: 'parmesan',
      options: [
        { key: 'pecorino', name: 'pecorino', note: 'Fåremælk; saltere og skarpere, så smag til med salt.', original: false, amount: null, category: null },
        { key: 'grana padano', name: 'grana padano', note: null, original: false, amount: null, category: null },
      ],
    })
  })

  it('offers the ingredient back, and the other substitutes, once swapped', () => {
    const [row] = buildRows([parmesan({ merged_into_key: 'pecorino', merged_into_name: 'pecorino' })], true)
    expect(row.name).toBe('pecorino')
    expect(swapsFor(row, SUBS)?.options.map((o) => [o.key, o.original])).toEqual([['parmesan', true], ['grana padano', false]])
  })

  it('offers nothing for a bought line, a line with no substitutes, or parts of different ingredients', () => {
    expect(swapsFor(buildRows([parmesan({ checked_at: '2026-12-16T10:00:00Z' })], true)[0], SUBS)).toBeNull()
    expect(swapsFor(buildRows([listItem({ key: 'dild', name: 'dild' })], true)[0], SUBS)).toBeNull()
    const [mixed] = buildRows([parmesan(), listItem({ id: 'b', key: 'pecorino', name: 'pecorino', merged_into_key: 'parmesan', merged_into_name: 'parmesan' })], true)
    expect(mixed.parts).toHaveLength(2)
    expect(swapsFor(mixed, SUBS)).toBeNull()
  })
})

describe('swapPatches', () => {
  it('buys every open part as the substitute, and back as itself', () => {
    const [row] = buildRows([parmesan(), parmesan({ id: 'b', recipe_id: 'r2' })], true)
    const [pecorino] = swapsFor(row, SUBS)!.options
    expect(swapPatches(row, pecorino)).toEqual([
      { id: 'a', patch: { merged_into_key: 'pecorino', merged_into_name: 'pecorino' } },
      { id: 'b', patch: { merged_into_key: 'pecorino', merged_into_name: 'pecorino' } },
    ])
    const [swapped] = buildRows([parmesan({ merged_into_key: 'pecorino', merged_into_name: 'pecorino' })], true)
    expect(swapPatches(swapped, swapsFor(swapped, SUBS)!.options[0])).toEqual([{ id: 'a', patch: { merged_into_key: null, merged_into_name: null } }])
  })
})

describe('amounts on a swap', () => {
  const gaer = (over = {}) => listItem({ id: 'g', key: 'gær', name: 'gær', qty: 25, unit: 'g', plan_id: 'p1', recipe_id: 'r1', ...over })
  const vanilla = (over = {}) => listItem({ id: 'v', key: 'vaniljestang', name: 'vaniljestang', qty: 1, unit: 'stk', plan_id: 'p1', recipe_id: 'r1', ...over })
  const optionFor = (item: ReturnType<typeof listItem>, key: string) => swapsFor(buildRows([item], true)[0], SUBS)!.options.find((o) => o.key === key)!

  it('gives the substitute amount for the toast, in whole grams', () => {
    const [row] = buildRows([gaer()], true)
    expect(swapTotal(row, optionFor(gaer(), 'tørgær'))).toBe('6 g')
  })

  it('changes the unit where the source gives one: a vanilla pod is half a teaspoon of powder', () => {
    const [row] = buildRows([vanilla({ qty: 3 })], true)
    expect(swapTotal(row, optionFor(vanilla(), 'vaniljepulver'))).toBe('1½ tsk')
  })

  it('shows a swapped line in the substitute amount, and an unconvertible unit without an amount', () => {
    const swapped = (over = {}) => gaer({ merged_into_key: 'tørgær', merged_into_name: 'tørgær', ...over })
    expect(boughtTotal(buildRows([swapped()], true)[0], SUBS)).toBe('6 g')
    expect(boughtTotal(buildRows([swapped({ qty: 1, unit: 'pk' })], true)[0], SUBS)).toBe('')
  })

  it('keeps a 1:1 swap and the way back in the original amount', () => {
    const [row] = buildRows([parmesan()], true)
    expect(swapTotal(row, swapsFor(row, SUBS)!.options[0])).toBe('50 g')
    const [back] = buildRows([gaer({ merged_into_key: 'tørgær', merged_into_name: 'tørgær' })], true)
    expect(swapTotal(back, swapsFor(back, SUBS)!.options[0])).toBe('25 g')
    expect(boughtTotal(buildRows([parmesan({ merged_into_key: 'pecorino', merged_into_name: 'pecorino' })], true)[0], SUBS)).toBe('50 g')
  })
})

describe('a swap through the ingredient weight', () => {
  const SHEETS = indexSubstitutes([
    { ingredient: 'friske lasagneplader', substitute: 'lasagneplader', name: 'lasagneplader', list_name: 'lasagneplader', note: null, ratio: 0.75, from_units: ['g'], to_unit: null, unit_g: { pakke: 250, stk: 42 }, category: 'grain', ingredient_category: 'chilled' },
    { ingredient: 'frisk spinat', substitute: 'frossen spinat', name: 'frossen spinat', list_name: 'frossen spinat', note: null, ratio: 1, from_units: ['g'], to_unit: null, unit_g: { pose: 100 }, category: 'frozen', ingredient_category: 'vegetables' },
  ])
  const sheets = (over = {}) => listItem({ id: 's', key: 'friske lasagneplader', name: 'friske lasagneplader', category: 'chilled', qty: 1, unit: 'pakke', plan_id: 'p1', recipe_id: 'r1', ...over })
  const swapped = (over = {}) => sheets({ merged_into_key: 'lasagneplader', merged_into_name: 'lasagneplader', ...over })

  it('converts a pack through its grams, rounded to 10 g', () => {
    expect(boughtTotal(buildRows([swapped()], true)[0], SHEETS)).toBe('190 g')
    expect(boughtTotal(buildRows([swapped({ qty: 8, unit: 'stk' })], true)[0], SHEETS)).toBe('250 g')
    expect(boughtTotal(buildRows([swapped({ qty: 200, unit: 'g' })], true)[0], SHEETS)).toBe('150 g')
    expect(boughtTotal(buildRows([swapped({ qty: 2, unit: 'dl' })], true)[0], SHEETS)).toBe('')
  })

  it('buys the substitute in its buy unit where it has one', () => {
    setShopFacts([{ name: 'frossen spinat', buy_unit: 'stk', unit_g: { stk: 450 } } as never])
    const leaves = listItem({ id: 'f', key: 'frisk spinat', name: 'frisk spinat', qty: 6, unit: 'pose', merged_into_key: 'frossen spinat', merged_into_name: 'frossen spinat' })
    expect(boughtTotal(buildRows([leaves], true)[0], SHEETS)).toBe('2 stk')
    setShopFacts([])
  })

  it('moves the line to the section of the substitute, and back', () => {
    const [row] = buildRows([sheets()], true)
    const [dried] = swapsFor(row, SHEETS)!.options
    expect(swapPatches(row, dried)).toEqual([{ id: 's', patch: { merged_into_key: 'lasagneplader', merged_into_name: 'lasagneplader', category: 'grain' } }])
    const [back] = buildRows([swapped({ category: 'grain' })], true)
    expect(swapPatches(back, swapsFor(back, SHEETS)!.options[0])).toEqual([{ id: 's', patch: { merged_into_key: null, merged_into_name: null, category: 'chilled' } }])
  })
})

describe('substitutesText', () => {
  it('lists each ingredient with its swaps and notes, and says when there are none', () => {
    expect(substitutesText(['parmesan'], [
      { ingredient: 'parmesan', name: 'pecorino', note: 'Fåremælk.' },
      { ingredient: 'parmesan', name: 'grana padano', note: null },
    ])).toBe('parmesan: pecorino (Fåremælk.); grana padano')
    expect(substitutesText(['safran'], [])).toBe('Ingen kendte erstatninger for safran. Sig det til familien.')
  })
})
