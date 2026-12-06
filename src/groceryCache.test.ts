import { describe, expect, it, vi } from 'vitest'
import type { GroceryLine } from './api'
import { createGroceryCache } from './groceryCache'

const line = (raw: string) => ({ raw, recipe_id: 'r1' }) as unknown as GroceryLine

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
