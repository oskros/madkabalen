import { DbError } from './errors'
import { cleanComment } from './reviewRules'

/** A review as the bell shows it: no stars means no review. */
export type Review = { stars: number; note: string }

export const NO_REVIEW: Review = { stars: 0, note: '' }

export type QuickStatus = 'idle' | 'saving' | 'saved' | 'failed'

export type QuickRate = { want: Review; saved: Review | null; status: QuickStatus; noteOpen: boolean }

export const QUICK_START: QuickRate = { want: NO_REVIEW, saved: null, status: 'idle', noteOpen: false }

export type ReviewWriter = {
  post: (recipeId: string, rating: number, comment: string | null) => Promise<void>
  edit: (recipeId: string, rating: number, comment: string | null) => Promise<void>
  remove: (recipeId: string) => Promise<void>
}

/** Brings the person's review of a dish to `want` and returns what is now stored. */
export async function syncReview(writer: ReviewWriter, recipeId: string, saved: Review | null, want: Review): Promise<Review | null> {
  if (want.stars === 0) {
    if (saved) await writer.remove(recipeId)
    return null
  }
  const comment = cleanComment(want.note)
  const next = { stars: want.stars, note: comment ?? '' }
  if (saved) {
    await writer.edit(recipeId, want.stars, comment)
    return next
  }
  try {
    await writer.post(recipeId, want.stars, comment)
  } catch (e) {
    if (!(e instanceof DbError && e.code === 'MP409')) throw e
    await writer.edit(recipeId, want.stars, comment)
  }
  return next
}

export const pickStars = (s: QuickRate, stars: number): QuickRate => ({ ...s, want: { ...s.want, stars }, status: 'saving' })
export const undo = (s: QuickRate): QuickRate => ({ ...s, want: NO_REVIEW, status: 'saving', noteOpen: false })
export const saveNote = (s: QuickRate, note: string): QuickRate => ({ ...s, want: { ...s.want, note }, status: 'saving' })
export const retry = (s: QuickRate): QuickRate => ({ ...s, status: 'saving' })
export const stored = (s: QuickRate, saved: Review | null): QuickRate => ({ ...s, saved, want: saved ?? NO_REVIEW, status: saved ? 'saved' : 'idle', noteOpen: false })
export const failed = (s: QuickRate): QuickRate => ({ ...s, status: 'failed' })
export const openNote = (s: QuickRate, open: boolean): QuickRate => ({ ...s, noteOpen: open })
