import { isNetworkError, readJson } from './listSync'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export const householdKey = (userId: string) => `madplan-household:${userId}`
export const plansKey = (userId: string) => `madplan-plans:${userId}`

function keep(storage: Storage, key: string, value: unknown) {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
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
