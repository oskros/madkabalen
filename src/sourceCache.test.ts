import { describe, expect, it, vi } from 'vitest'
import { cachedSources, SOURCES_KEY, SOURCES_TTL_MS } from './sourceCache'
import { forgetLists } from './listSync'

const memory = (entries: [string, string][] = []) => {
  const data = new Map(entries)
  return {
    data,
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const OLD = [{ host: 'a.dk', recipes: 1 }]
const NEW = [{ host: 'b.dk', recipes: 2 }]
const T = 1_000_000_000

describe('cachedSources', () => {
  it('fetches and stores when nothing is cached', async () => {
    const storage = memory()
    const load = vi.fn().mockResolvedValue(NEW)
    expect(await cachedSources(load, storage, T)).toEqual(NEW)
    expect(JSON.parse(storage.data.get(SOURCES_KEY)!)).toEqual({ at: T, sources: NEW })
  })

  it('returns a fresh cache without fetching', async () => {
    const storage = memory([[SOURCES_KEY, JSON.stringify({ at: T, sources: OLD })]])
    const load = vi.fn().mockResolvedValue(NEW)
    expect(await cachedSources(load, storage, T + SOURCES_TTL_MS)).toEqual(OLD)
    expect(load).not.toHaveBeenCalled()
  })

  it('returns a stale cache at once and refreshes it in the background', async () => {
    const storage = memory([[SOURCES_KEY, JSON.stringify({ at: T, sources: OLD })]])
    const load = vi.fn().mockResolvedValue(NEW)
    expect(await cachedSources(load, storage, T + SOURCES_TTL_MS + 1)).toEqual(OLD)
    expect(load).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(JSON.parse(storage.data.get(SOURCES_KEY)!).sources).toEqual(NEW))
  })

  it('keeps the stale cache when the refresh fails', async () => {
    const storage = memory([[SOURCES_KEY, JSON.stringify({ at: T, sources: OLD })]])
    expect(await cachedSources(() => Promise.reject(new Error('down')), storage, T + 2 * SOURCES_TTL_MS)).toEqual(OLD)
  })

  it('fetches when the cache is corrupt', async () => {
    for (const bad of ['{', 'null', '{"at":"x","sources":[]}', '{"at":1}']) {
      const load = vi.fn().mockResolvedValue(NEW)
      expect(await cachedSources(load, memory([[SOURCES_KEY, bad]]), T)).toEqual(NEW)
      expect(load).toHaveBeenCalledOnce()
    }
  })

  it('is forgotten on sign-out', () => {
    const storage = memory([[SOURCES_KEY, '{}'], ['madplan-last-page:lister', '#lister']])
    forgetLists(storage)
    expect([...storage.data.keys()]).toEqual(['madplan-last-page:lister'])
  })
})
