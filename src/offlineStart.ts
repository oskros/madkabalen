import { isNetworkError, readJson } from './listSync'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export const householdKey = (userId: string) => `madplan-household:${userId}`
export const plansKey = (userId: string) => `madplan-plans:${userId}`
export const adminKey = (userId: string) => `madplan-admin:${userId}`
export const menusKey = (householdId: string, part: string) => `madplan-menus:${householdId}:${part}`

function keep(storage: Storage, key: string, value: unknown) {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

/** Like cachedOrFetch, and says whether the value came from the cache because the network is down. */
export async function cachedOrOffline<T>(key: string, get: () => Promise<T>, storage: Storage = localStorage, online = () => navigator.onLine): Promise<{ value: T; offline: boolean }> {
  if (!online()) {
    const cached = readJson<T | null>(storage, key, null)
    if (cached !== null) return { value: cached, offline: true }
    throw new Error('Failed to fetch: offline')
  }
  try {
    const value = await get()
    keep(storage, key, value)
    return { value, offline: false }
  } catch (e) {
    const cached = readJson<T | null>(storage, key, null)
    if (cached !== null && isNetworkError(e instanceof Error ? e.message : String(e), online())) return { value: cached, offline: true }
    throw e
  }
}

export function forget(key: string, storage: Storage = localStorage) {
  keep(storage, key, null)
}

export function remember(key: string, value: unknown, storage: Storage = localStorage) {
  keep(storage, key, value)
}

export async function cachedOrFetch<T>(key: string, get: () => Promise<T>, storage: Storage = localStorage, online = () => navigator.onLine): Promise<T> {
  try {
    const value = await get()
    keep(storage, key, value)
    return value
  } catch (e) {
    const cached = readJson<T | null>(storage, key, null)
    if (cached !== null && isNetworkError(e instanceof Error ? e.message : String(e), online())) return cached
    throw e
  }
}
