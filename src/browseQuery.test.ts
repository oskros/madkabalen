import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { name: string; args: Record<string, unknown> }[] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args })
      return { data: [], error: null }
    },
  },
}))
import { browse } from './api'

beforeEach(() => {
  calls.length = 0
})

describe('browse', () => {
  it('sends p_kid only when the kid filter is set, so callers without it keep the old call', async () => {
    await browse({ mealType: 'main' })
    await browse({ mealType: 'main', kid: 'yes' })
    await browse({ kid: 'maybe' })
    expect(calls.map((c) => c.name)).toEqual(['browse_recipes', 'browse_recipes', 'browse_recipes'])
    expect(calls[0].args).not.toHaveProperty('p_kid')
    expect(calls[1].args).toMatchObject({ p_kid: 'yes', p_meal_type: 'main' })
    expect(calls[2].args).toMatchObject({ p_kid: 'maybe', p_meal_type: null })
  })
})
