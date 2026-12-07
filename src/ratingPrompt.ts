import { copenhagenNow, dayHeading, dayNo, daysBetween } from './dates'
import type { Slot } from './types'

const day = 1440
export const promptDelay = 120
export const promptDays = 7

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

/** Dinners the person still owes a rating, newest first. After a week the taste is too far gone to rate from the card; older dinners are rated from past plans. */
export function pendingRatings(dinners: Slot[], skipped: Set<string>, now: Date, dinnerTime: string): Slot[] {
  const today = dayNo(copenhagenNow(now).date)
  return dinners
    .filter((s) => today - dayNo(s.date) <= promptDays)
    .filter((s) => !skipped.has(s.date) && needsRating(s) && isDue(s.date, now, dinnerTime))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function dinnerDay(date: string, today: string): string {
  const ago = daysBetween(date, today)
  if (ago <= 0) return 'I aften'
  if (ago === 1) return 'I går'
  return dayHeading(date)
}

export const ratingTab = (slot: Slot): 'main' | 'side' => (slot.main?.rating == null || !slot.side ? 'main' : 'side')
