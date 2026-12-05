import { describe, expect, it, vi } from 'vitest'
import type { GroceryLine } from './api'
import { createGroceryCache } from './groceryCache'

const line = (raw: string) => ({ raw, recipe_id: 'r1' }) as unknown as GroceryLine

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('grocery cache', () => {
  it('serves cached data and refreshes in the background', async () => {
    const lines = vi.fn().mockResolvedValue([line('1 løg')])
    const checks = vi.fn().mockResolvedValue(new Set(['løg']))
    const cache = createGroceryCache({ lines, checks })
    expect(cache.peek('p1', 'a')).toBeNull()
    await cache.refresh('p1', 'a')
    expect(cache.peek('p1', 'a')?.checked.has('løg')).toBe(true)
    const pending = cache.refresh('p1', 'a')
    expect(cache.peek('p1', 'a')?.lines).toHaveLength(1)
    await pending
    expect(lines).toHaveBeenCalledTimes(2)
  })

  it('shares one request between concurrent refreshes', async () => {
    const lines = vi.fn().mockResolvedValue([])
    const cache = createGroceryCache({ lines, checks: vi.fn().mockResolvedValue(new Set()) })
    await Promise.all([cache.refresh('p1', 'a'), cache.refresh('p1', 'a')])
    expect(lines).toHaveBeenCalledTimes(1)
  })

  it('shows the last list for the plan while a changed plan loads', async () => {
    const lines = vi.fn().mockResolvedValueOnce([line('1 løg')]).mockResolvedValueOnce([line('2 gulerødder')])
    const cache = createGroceryCache({ lines, checks: vi.fn().mockResolvedValue(new Set()) })
    await cache.refresh('p1', 'a')
    expect(cache.peek('p1', 'b')?.lines[0].raw).toBe('1 løg')
    expect(cache.peek('p2', 'a')).toBeNull()
    await cache.refresh('p1', 'b')
    expect(cache.peek('p1', 'b')?.lines[0].raw).toBe('2 gulerødder')
  })

  it('keeps an optimistic check when an older fetch lands afterwards', async () => {
    const slow = deferred<Set<string>>()
    const checks = vi.fn().mockResolvedValueOnce(new Set()).mockReturnValueOnce(slow.promise)
    const cache = createGroceryCache({ lines: vi.fn().mockResolvedValue([]), checks })
    await cache.refresh('p1', 'a')
    const refreshing = cache.refreshChecks('p1')
    cache.setChecked('p1', 'løg', true)
    slow.resolve(new Set())
    await refreshing
    expect(cache.peek('p1', 'a')?.checked.has('løg')).toBe(true)
  })

  it('notifies subscribers on changes', async () => {
    const cache = createGroceryCache({ lines: vi.fn().mockResolvedValue([]), checks: vi.fn().mockResolvedValue(new Set()) })
    const fn = vi.fn()
    const off = cache.subscribe(fn)
    await cache.refresh('p1', 'a')
    cache.setChecked('p1', 'løg', true)
    off()
    cache.setChecked('p1', 'løg', false)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
