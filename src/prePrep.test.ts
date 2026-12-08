import { describe, expect, it, vi } from 'vitest'

const asked: string[][] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    from: () => ({
      select: () => ({
        in: (_col: string, ids: string[]) => {
          asked.push(ids)
          return { gt: async () => ({ data: ids.filter((id) => id.endsWith('7')).map((id) => ({ id, pre_prep_minutes: 60 })), error: null }) }
        },
      }),
    }),
  },
}))
import { prePrep } from './api'

describe('prePrep', () => {
  it('asks in chunks of 80 and merges the answers', async () => {
    asked.length = 0
    const ids = Array.from({ length: 212 }, (_, i) => `r${i}`)
    const prep = await prePrep(ids)
    expect(asked.map((c) => c.length)).toEqual([80, 80, 52])
    expect(Object.keys(prep)).toHaveLength(ids.filter((id) => id.endsWith('7')).length)
    expect(prep.r197).toBe(60)
  })

  it('asks nothing for no ids', async () => {
    asked.length = 0
    expect(await prePrep([])).toEqual({})
    expect(asked).toEqual([])
  })
})
