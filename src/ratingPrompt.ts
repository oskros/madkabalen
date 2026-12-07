import { copenhagenNow, dayNo } from './dates'
import type { Slot } from './types'

const day = 1440
export const promptDelay = 120

export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** A dinner is asked about from two hours after the household's dinner time. */
export function isDue(date: string, now: Date, dinnerTime: string): boolean {
  const here = copenhagenNow(now)
  return dayNo(here.date) * day + here.minutes >= dayNo(date) * day + minutesOf(dinnerTime) + promptDelay
}

export function needsRating(slot: Slot | undefined): slot is Slot {
  if (!slot?.main) return false
  return slot.main.rating == null || (slot.side !== null && slot.side.rating == null)
}

/** Dinners the person still owes a rating, newest first. Nothing expires: a dinner waits until it is rated or skipped. */
export function pendingRatings(dinners: Slot[], skipped: Set<string>, now: Date, dinnerTime: string): Slot[] {
  return dinners
    .filter((s) => !skipped.has(s.date) && needsRating(s) && isDue(s.date, now, dinnerTime))
    .sort((a, b) => b.date.localeCompare(a.date))
}
