import { readJson } from './listSync'
import type { Recipe } from './types'

export type BrowsePage = { recipes: Recipe[]; total: number }

const SEEN_MAX = 12
const seen = new Map<string, BrowsePage>()

export const browseStoreKey = (householdId: string) => `madplan-browse:${householdId}`

type Stored = { key: string; page: BrowsePage }

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export function browsedNow(householdId: string, key: string, storage: Storage = localStorage): BrowsePage | null {
  const hit = seen.get(`${householdId}|${key}`)
  if (hit) return hit
  const stored = readJson<Partial<Stored> | null>(storage, browseStoreKey(householdId), null)
  return stored?.key === key && Array.isArray(stored.page?.recipes) && typeof stored.page.total === 'number' ? stored.page : null
}

export function keepBrowsed(householdId: string, key: string, page: BrowsePage, persist: boolean, storage: Storage = localStorage) {
  const k = `${householdId}|${key}`
  seen.delete(k)
  seen.set(k, page)
  if (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value!)
  if (!persist) return
  try {
    storage.setItem(browseStoreKey(householdId), JSON.stringify({ key, page }))
  } catch {
    return
  }
}
