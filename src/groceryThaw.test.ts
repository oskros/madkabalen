import { describe, expect, it, vi } from 'vitest'

const LINES = [
  { recipe_id: 'r1', ingredient_index: 0, raw: '400 g rejer fra frost, optøede', name: 'reje', shop: null },
  { recipe_id: 'r1', ingredient_index: 1, raw: '200 g ærter fra frost (optøet)', name: 'ærter', shop: null },
  { recipe_id: 'r2', ingredient_index: 0, raw: '400 g rejer fra frost, optøede', name: 'reje', shop: null },
]
const asked: unknown[] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (name: string, args: { p_ids?: string[] }) => {
      asked.push([name, args])
      if (name === 'grocery_items') return { data: LINES, error: null }
      return { data: [{ recipe_id: 'r1', original: '400 g rejer fra frost, optøede' }], error: null }
    },
  },
}))
import { groceryLines } from './api'

describe('groceryLines', () => {
  it('marks the lines a recipe wants thawed, by recipe and text', async () => {
    const lines = await groceryLines('p1')
    expect(lines.map((l) => l.thaw ?? false)).toEqual([true, false, false])
    expect(asked[1]).toEqual(['recipe_thaw_lines', { p_ids: ['r1', 'r2'] }])
  })
})
