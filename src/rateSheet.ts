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
