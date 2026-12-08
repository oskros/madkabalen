import { cleanComment } from './reviewRules'

export type Picked = { rating: number | null; comment: string }

export const EMPTY_PICK: Picked = { rating: null, comment: '' }

/** Whether the composer holds something not yet sent: anything at all for a new review, a difference for an edit. */
export function changed(base: Picked | null, picked: Picked): boolean {
  const comment = cleanComment(picked.comment)
  if (!base) return picked.rating != null || comment != null
  return picked.rating !== base.rating || comment !== cleanComment(base.comment)
}

type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const draftKey = (scope: string, recipeId: string) => `madplan-review-draft:${scope}:${recipeId}`

export function readDraft(storage: Pick<Storage, 'getItem'>, key: string): Picked | null {
  try {
    const d = JSON.parse(storage.getItem(key) ?? 'null') as Partial<Picked> | null
    if (!d || typeof d.comment !== 'string' || !(d.rating === null || typeof d.rating === 'number')) return null
    return { rating: d.rating, comment: d.comment }
  } catch {
    return null
  }
}

export function keepDraft(storage: DraftStore, key: string, base: Picked | null, picked: Picked) {
  try {
    if (changed(base, picked)) storage.setItem(key, JSON.stringify(picked))
    else storage.removeItem(key)
  } catch {}
}

export function dropDraft(storage: DraftStore, key: string) {
  try {
    storage.removeItem(key)
  } catch {}
}
