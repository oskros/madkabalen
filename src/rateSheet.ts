import { cleanComment } from './ratings'

/** What this person has stored for a dish. `comment` is undefined until their rating row is loaded. */
export type Stored = { rating: number | null; comment?: string | null }
export type Picked = { rating: number | null; comment: string }
export type RateWrite = { rating: number | null; comment?: string | null }

export function rateWrite(stored: Stored, picked: Picked): RateWrite | null {
  const comment = cleanComment(picked.comment)
  if (picked.rating == null) return stored.rating == null ? null : { rating: null }
  const known = stored.comment !== undefined
  if (!known && comment == null) return picked.rating === stored.rating ? null : { rating: picked.rating }
  if (picked.rating === stored.rating && comment === (stored.comment ?? null)) return null
  return { rating: picked.rating, comment }
}

type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const draftKey = (scope: string, date: string, recipeId: string) => `madplan-rate-draft:${scope}:${date}:${recipeId}`

export function readDraft(storage: Pick<Storage, 'getItem'>, key: string): Picked | null {
  try {
    const d = JSON.parse(storage.getItem(key) ?? 'null') as Partial<Picked> | null
    if (!d || typeof d.comment !== 'string' || !(d.rating === null || typeof d.rating === 'number')) return null
    return { rating: d.rating, comment: d.comment }
  } catch {
    return null
  }
}

export function keepDraft(storage: DraftStore, key: string, stored: Stored, picked: Picked) {
  try {
    if (rateWrite(stored, picked)) storage.setItem(key, JSON.stringify(picked))
    else storage.removeItem(key)
  } catch {}
}

export function dropDrafts(storage: DraftStore, keys: string[]) {
  try {
    keys.forEach((k) => storage.removeItem(k))
  } catch {}
}
