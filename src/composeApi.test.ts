import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { name: string; args: Record<string, unknown> }[] = []
let failCards = false
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args })
      if (name === 'compose_plates') {
        const mains = (args.p_mains as string[]).filter((id) => id !== 'gone')
        return { data: mains.map((id) => ({ main_id: id, needs: { needs_side: true }, sides: [{ id: `${id}-side`, heroes: [], proteins: [] }] })), error: null }
      }
      if (failCards) return { data: null, error: { message: 'Failed to fetch', code: '' } }
      return { data: (args.p_ids as string[]).filter((id) => !id.startsWith('hidden')).map((id) => ({ id, name: id })), error: null }
    },
  },
}))
import { compose, withCards } from './api'
import { pickPlate } from './planner'
import { composeKey } from '../supabase/functions/_shared/composer'
import type { Pools } from './types'

const pools = (): Pools => ({ mains: [], veg: [], seed: 'draw', month: 7, composed: new Map(), sideCards: new Map() })
const settings = { avoid: [], include: ['squash'] }

beforeEach(() => {
  calls.length = 0
  failCards = false
})

describe('compose', () => {
  it('asks once per evening diet, then fetches the ranked sides\' cards', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'a' } }, { main: { id: 'b' }, diet: 'vegan' }, { main: { id: 'c' } }])
    expect(calls.filter((c) => c.name === 'compose_plates').map((c) => c.args)).toEqual([
      expect.objectContaining({ p_mains: ['a', 'c'], p_diets: ['', ''], p_month: 7, p_seed: 'draw', p_include: ['squash'] }),
      expect.objectContaining({ p_mains: ['b'], p_diets: ['vegan'] }),
    ])
    expect(p.composed!.get(composeKey('b', 'vegan'))?.sides.map((s) => s.id)).toEqual(['b-side'])
    expect([...p.sideCards!.keys()].sort()).toEqual(['a-side', 'b-side', 'c-side'])
  })

  it('asks nothing for a main it already ranked, unless Byt asks afresh', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'a' } }])
    calls.length = 0
    await compose(p, settings, [{ main: { id: 'a' } }])
    expect(calls).toEqual([])
    await compose(p, settings, [{ main: { id: 'a' } }], { seed: 'new', limit: 20 })
    expect(calls[0].args).toMatchObject({ p_seed: 'new', p_limit: 20 })
  })

  it('remembers a main the household filters leave out as needing nothing', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'gone' } }])
    expect(p.composed!.get(composeKey('gone', undefined))).toMatchObject({ needs: { needs_side: false }, sides: [] })
  })
})

describe('sides ranked for a new plan', () => {
  const main = (id: string) => ({ id, name: id, heroes: [], proteins: [] }) as never
  const dinner = (id: string) => ({ day: 1, date: '2026-12-28', main: main(id), side: null, kept: false })

  it('fetches no cards while ranking, then only the picked side\'s card', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'a' } }, { main: { id: 'b' } }], undefined, true)
    expect(calls.filter((c) => c.name === 'recipe_cards')).toEqual([])
    const plate = pickPlate(p, 1, [], main('a'), new Set(), undefined)
    expect(plate.side?.id).toBe('a-side')
    const [filled] = await withCards([{ ...dinner('a'), side: plate.side }])
    expect(calls.filter((c) => c.name === 'recipe_cards').map((c) => c.args.p_ids)).toEqual([['a-side']])
    expect(filled.side).toEqual({ id: 'a-side', name: 'a-side' })
  })

  it('picks from the same ranking with and without the cards', async () => {
    const later = pools()
    await compose(later, settings, [{ main: { id: 'a' } }], undefined, true)
    const now = pools()
    await compose(now, settings, [{ main: { id: 'a' } }])
    expect(pickPlate(later, 1, [], main('a'), new Set(), undefined).side?.id).toBe(pickPlate(now, 1, [], main('a'), new Set(), undefined).side?.id)
  })

  it('fails when a picked side\'s card does not come', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'hidden' } }], undefined, true)
    const side = pickPlate(p, 1, [], main('hidden'), new Set(), undefined).side
    await expect(withCards([{ ...dinner('hidden'), side }])).rejects.toThrow()
    failCards = true
    await compose(p, settings, [{ main: { id: 'a' } }], undefined, true)
    await expect(withCards([{ ...dinner('a'), side: pickPlate(p, 1, [], main('a'), new Set(), undefined).side }])).rejects.toThrow()
  })

  it('fetches the waiting cards when Byt later asks for the same main', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'a' } }], undefined, true)
    await compose(p, settings, [{ main: { id: 'a' } }])
    expect(calls.filter((c) => c.name === 'compose_plates')).toHaveLength(1)
    expect(p.sideCards!.get('a-side')).toEqual({ id: 'a-side', name: 'a-side' })
    expect(p.uncarded!.size).toBe(0)
  })
  it('fetches every dish\'s card for a new plan, as a reload shows it', async () => {
    const p = pools()
    await compose(p, settings, [{ main: { id: 'a' } }], undefined, true)
    const side = pickPlate(p, 1, [], main('a'), new Set(), undefined).side
    const [filled] = await withCards([{ ...dinner('a'), side }], true)
    expect(calls.filter((c) => c.name === 'recipe_cards').map((c) => (c.args.p_ids as string[]).sort())).toEqual([['a', 'a-side']])
    expect(filled.main).toEqual({ id: 'a', name: 'a' })
    expect(filled.side).toEqual({ id: 'a-side', name: 'a-side' })
  })

  it('asks for nothing when no side waits for its card', async () => {
    const d = [{ ...dinner('a'), side: { id: 'x', name: 'x' } as never }]
    expect(await withCards(d)).toBe(d)
    expect(calls).toEqual([])
  })
})
