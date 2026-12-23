import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { name: string; args: Record<string, unknown> }[] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args })
      if (name === 'compose_plates') {
        const mains = (args.p_mains as string[]).filter((id) => id !== 'gone')
        return { data: mains.map((id) => ({ main_id: id, needs: { needs_side: true }, sides: [{ id: `${id}-side`, heroes: [], proteins: [] }] })), error: null }
      }
      return { data: (args.p_ids as string[]).map((id) => ({ id, name: id })), error: null }
    },
  },
}))
import { compose } from './api'
import { composeKey } from '../supabase/functions/_shared/composer'
import type { Pools } from './types'

const pools = (): Pools => ({ mains: [], veg: [], seed: 'draw', month: 7, composed: new Map(), sideCards: new Map() })
const settings = { avoid: [], include: ['squash'] }

beforeEach(() => {
  calls.length = 0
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
