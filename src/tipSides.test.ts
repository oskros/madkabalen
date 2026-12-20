import { describe, expect, it, vi } from 'vitest'

const calls: Record<string, unknown>[] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    from: (table: string) => {
      const res = { data: table === 'recipe_pairing' ? [{ recipe_id: 'boennesalat' }, { recipe_id: 'salat' }] : [], error: null }
      const chain = { eq: () => chain, then: (done: (r: typeof res) => unknown) => Promise.resolve(res).then(done) }
      return { select: () => chain }
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'household_staples') return { data: [], error: null }
      calls.push(args)
      const ids = args.p_ids as string[] | undefined
      return { data: ids ? ids.filter((id) => id !== 'hidden').map((id) => ({ id, name: id })) : [{ id: 'salat', name: 'Salat' }], error: null }
    },
  },
}))
import { loadSidePools, withExtraSides } from './api'
import { DEFAULT_PLAN_SETTINGS, type Recipe } from './types'

const main = (sides: string[]) => ({ id: 'm', name: 'M', pairing: { served_with: [{ name: 'x', kind: 'salat', staple: null, sides }] } }) as unknown as Recipe

describe('the side recipes a source suggests', () => {
  it('join the side pool through the household filters, when the random draw missed them', async () => {
    calls.length = 0
    const pools = await loadSidePools(DEFAULT_PLAN_SETTINGS, [], 12, [main(['salat', 'agurkesalat', 'hidden'])])
    expect(pools.sides.map((r) => r.id)).toEqual(['salat', 'agurkesalat'])
    expect(calls.at(-1)).toMatchObject({ p_meal_type: 'side', p_ids: ['agurkesalat', 'hidden'] })
  })

  it('cost no call when the pool already holds them', async () => {
    calls.length = 0
    const pools = { mains: [], veg: [], sides: [{ id: 'salat' } as Recipe] }
    expect(await withExtraSides(pools, [main(['salat'])], DEFAULT_PLAN_SETTINGS, 12)).toBe(pools)
    expect(calls).toEqual([])
  })
})

describe('the sides full of protein', () => {
  const thin = { id: 't', name: 'T', pairing: { protein: 'some', soup: false } } as unknown as Recipe
  const full = { id: 'f', name: 'F', pairing: { protein: 'full', soup: false } } as unknown as Recipe

  it('join the pool when a main has only some protein', async () => {
    calls.length = 0
    const pools = { mains: [], veg: [], sides: [{ id: 'salat' } as Recipe] }
    expect((await withExtraSides(pools, [thin], DEFAULT_PLAN_SETTINGS, 12)).sides.map((r) => r.id)).toEqual(['salat', 'boennesalat'])
    expect(calls.at(-1)).toMatchObject({ p_meal_type: 'side', p_ids: ['boennesalat'] })
  })

  it('stay out when every main has full protein', async () => {
    calls.length = 0
    const pools = { mains: [], veg: [], sides: [] }
    expect(await withExtraSides(pools, [full], DEFAULT_PLAN_SETTINGS, 12)).toBe(pools)
    expect(calls).toEqual([])
  })
})
