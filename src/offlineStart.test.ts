import { describe, expect, it } from 'vitest'
import { cachedOrFetch, cachedOrOffline } from './offlineStart'

function memory(entries: [string, string][] = []) {
  const data = new Map(entries)
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
}

const home = { id: 'h1', name: 'Hjemme' }
const offline = () => Promise.reject(new Error('TypeError: Failed to fetch'))

describe('cachedOrFetch', () => {
  it('keeps what it fetched', async () => {
    const storage = memory()
    expect(await cachedOrFetch('k', async () => home, storage, () => true)).toEqual(home)
    expect(JSON.parse(storage.data.get('k')!)).toEqual(home)
  })

  it('starts from the last result without a network', async () => {
    const storage = memory([['k', JSON.stringify(home)]])
    expect(await cachedOrFetch('k', offline, storage, () => false)).toEqual(home)
  })

  it('still fails without a network when nothing is kept', async () => {
    await expect(cachedOrFetch('k', offline, memory(), () => false)).rejects.toThrow('Failed to fetch')
  })

  it('fails on a database error even with something kept', async () => {
    const storage = memory([['k', JSON.stringify(home)]])
    await expect(cachedOrFetch('k', () => Promise.reject(new Error('permission denied')), storage, () => true)).rejects.toThrow('permission denied')
  })

  it('forgets the household once it is gone', async () => {
    const storage = memory([['k', JSON.stringify(home)]])
    expect(await cachedOrFetch('k', async () => null, storage, () => true)).toBeNull()
    expect(storage.data.has('k')).toBe(false)
  })
})

describe('cachedOrOffline', () => {
  it('says when the value is the kept one, and does not wait for a network it does not have', async () => {
    const storage = memory([['k', JSON.stringify(home)]])
    let asked = false
    expect(await cachedOrOffline('k', async () => {
      asked = true
      return home
    }, storage, () => false)).toEqual({ value: home, offline: true })
    expect(asked).toBe(false)
    expect(await cachedOrOffline('k', offline, storage, () => true)).toEqual({ value: home, offline: true })
    expect(await cachedOrOffline('k', async () => home, storage, () => true)).toEqual({ value: home, offline: false })
    await expect(cachedOrOffline('k', offline, memory(), () => false)).rejects.toThrow('Failed to fetch')
  })
})
