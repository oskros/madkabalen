import { describe, expect, it } from 'vitest'
import { budgetLeftPct, costMicroUsd, historyText, validPicks } from '../supabase/functions/chat/logic'

describe('costMicroUsd', () => {
  it('prices Haiku 5.5 tokens in micro-USD', () => {
    expect(costMicroUsd({ input: 10_000, output: 1_000, cacheRead: 0, cacheWrite: 0 })).toBe(1_500)
    expect(costMicroUsd({ input: 0, output: 0, cacheRead: 10_000, cacheWrite: 0 })).toBe(100)
    expect(costMicroUsd({ input: 0, output: 0, cacheRead: 0, cacheWrite: 10_000 })).toBe(1_250)
  })
  it('uses the long-prompt price above 100K prompt tokens', () => {
    expect(costMicroUsd({ input: 200_000, output: 1_000, cacheRead: 0, cacheWrite: 0 })).toBe(102_500)
  })
})

describe('validPicks', () => {
  const candidates = new Set(['a', 'b', 'c'])
  it('keeps one valid candidate per allowed day', () => {
    expect(validPicks([{ day: 2, recipe_id: 'a' }, { day: 3, recipe_id: 'b' }], [2, 3], candidates)).toEqual([
      { day: 2, recipe_id: 'a' },
      { day: 3, recipe_id: 'b' },
    ])
  })
  it('drops locked days, unknown recipes, repeats and junk', () => {
    expect(
      validPicks(
        [{ day: 1, recipe_id: 'a' }, { day: 2, recipe_id: 'x' }, { day: 2, recipe_id: 'a' }, { day: 2, recipe_id: 'b' }, { day: 3, recipe_id: 'a' }, null, 'junk'],
        [2, 3],
        candidates,
      ),
    ).toEqual([{ day: 2, recipe_id: 'a' }])
    expect(validPicks('nope', [2], candidates)).toEqual([])
  })
})

describe('historyText', () => {
  it('keeps the last messages, trimmed', () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), content: `besked ${i}` }))
    const text = historyText(lines, 10)
    expect(text.split('\n')).toHaveLength(10)
    expect(text.startsWith('Bruger: besked 2')).toBe(true)
  })
})

describe('budgetLeftPct', () => {
  it('clamps to 0-100', () => {
    expect(budgetLeftPct(0, 50_000)).toBe(100)
    expect(budgetLeftPct(19_000, 50_000)).toBe(62)
    expect(budgetLeftPct(60_000, 50_000)).toBe(0)
    expect(budgetLeftPct(10, 0)).toBe(0)
  })
})
