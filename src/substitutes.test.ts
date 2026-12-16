import { describe, expect, it, vi } from 'vitest'
import { buildRows } from './shoppingLists'
import { indexSubstitutes, swapPatches, swapsFor } from './substitutes'
import { listItem } from './testFixtures'
import { substitutesText } from '../supabase/functions/chat/apptools'

vi.mock('./api', () => ({}))

const SUBS = indexSubstitutes([
  { ingredient: 'parmesan', substitute: 'pecorino', name: 'pecorino', list_name: 'pecorino', note: 'Fåremælk; saltere og skarpere, så smag til med salt.' },
  { ingredient: 'parmesan', substitute: 'grana padano', name: 'grana padano', list_name: 'grana padano', note: null },
])

const parmesan = (over = {}) => listItem({ id: 'a', key: 'parmesan', name: 'parmesan', qty: 50, unit: 'g', plan_id: 'p1', recipe_id: 'r1', ...over })

describe('swapsFor', () => {
  it('offers the substitutes of an open line', () => {
    const [row] = buildRows([parmesan()], true)
    expect(swapsFor(row, SUBS)).toEqual({
      current: 'parmesan',
      options: [
        { key: 'pecorino', name: 'pecorino', note: 'Fåremælk; saltere og skarpere, så smag til med salt.', original: false },
        { key: 'grana padano', name: 'grana padano', note: null, original: false },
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

describe('substitutesText', () => {
  it('lists each ingredient with its swaps and notes, and says when there are none', () => {
    expect(substitutesText(['parmesan'], [
      { ingredient: 'parmesan', name: 'pecorino', note: 'Fåremælk.' },
      { ingredient: 'parmesan', name: 'grana padano', note: null },
    ])).toBe('parmesan: pecorino (Fåremælk.); grana padano')
    expect(substitutesText(['safran'], [])).toBe('Ingen kendte erstatninger for safran. Sig det til familien.')
  })
})
