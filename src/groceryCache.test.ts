import { describe, expect, it, vi } from 'vitest'
import type { GroceryLine } from './api'
import { createGroceryCache, linesMatch } from './groceryCache'

const line = (raw: string, recipe_id = 'r1') => ({ raw, recipe_id }) as unknown as GroceryLine

describe('linesMatch', () => {
  it('holds when the lines are for exactly the plan\'s recipes', () => {
    expect(linesMatch([line('1 løg', 'a'), line('salt', 'b')], [{ id: 'a' }, { id: 'b' }])).toBe(true)
    expect(linesMatch([line('1 løg', 'a'), line('laks', 'old')], [{ id: 'a' }, { id: 'b' }])).toBe(false)
    expect(linesMatch([line('1 løg', 'a')], [{ id: 'a' }, { id: 'b' }])).toBe(false)
    expect(linesMatch([line('1 løg', 'a')], [{ id: 'a' }, { id: 'b', ingredient_names: [] }])).toBe(true)
  })
})

describe('grocery cache for a plan still being saved', () => {
  it('loads again until the lines match the plan on screen, and only then has current lines', async () => {
    const load = vi.fn().mockResolvedValueOnce([line('laks', 'old')]).mockResolvedValueOnce([line('løg', 'new')])
    const cache = createGroceryCache(load, [0, 0])
    const seen: (GroceryLine[] | null)[] = []
    cache.subscribe(() => seen.push(cache.current('p1', 'b')))
    await cache.refresh('p1', 'b', (l) => l.every((x) => x.recipe_id === 'new'))
    expect(load).toHaveBeenCalledTimes(2)
    expect(seen[0]).toBeNull()
    expect(cache.current('p1', 'b')?.[0].raw).toBe('løg')
  })

  it('takes the lines after the last retry', async () => {
    const cache = createGroceryCache(vi.fn().mockResolvedValue([line('laks', 'old')]), [0, 0])
    await cache.refresh('p1', 'b', () => false)
    expect(cache.current('p1', 'b')).toHaveLength(1)
  })
})

describe('grocery cache', () => {
  it('serves cached data and refreshes in the background', async () => {
    const lines = vi.fn().mockResolvedValue([line('1 løg')])
    const cache = createGroceryCache(lines)
    expect(cache.peek('p1', 'a')).toBeNull()
    await cache.refresh('p1', 'a')
    const pending = cache.refresh('p1', 'a')
    expect(cache.peek('p1', 'a')).toHaveLength(1)
    await pending
    expect(lines).toHaveBeenCalledTimes(2)
  })

  it('shares one request between concurrent refreshes', async () => {
    const lines = vi.fn().mockResolvedValue([])
    const cache = createGroceryCache(lines)
    await Promise.all([cache.refresh('p1', 'a'), cache.refresh('p1', 'a')])
    expect(lines).toHaveBeenCalledTimes(1)
  })

  it('shows the last list for the plan while a changed plan loads', async () => {
    const lines = vi.fn().mockResolvedValueOnce([line('1 løg')]).mockResolvedValueOnce([line('2 gulerødder')])
    const cache = createGroceryCache(lines)
    await cache.refresh('p1', 'a')
    expect(cache.peek('p1', 'b')?.[0].raw).toBe('1 løg')
    expect(cache.peek('p2', 'a')).toBeNull()
    await cache.refresh('p1', 'b')
    expect(cache.peek('p1', 'b')?.[0].raw).toBe('2 gulerødder')
  })

  it('notifies subscribers on changes', async () => {
    const cache = createGroceryCache(vi.fn().mockResolvedValue([]))
    const fn = vi.fn()
    const off = cache.subscribe(fn)
    await cache.refresh('p1', 'a')
    off()
    await cache.refresh('p1', 'b')
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
