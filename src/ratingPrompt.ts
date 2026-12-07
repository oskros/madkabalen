import { addDays, copenhagenNow, dayNo } from './dates'
import type { Slot } from './types'

const day = 1440
export const promptDelay = 120
export const promptEnds = 12 * 60

export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** The evening whose dinner to ask about: from two hours after dinner time until noon the next day. */
export function promptDate(now: Date, dinnerTime: string): string | null {
  const here = copenhagenNow(now)
  const at = dayNo(here.date) * day + here.minutes
  for (const date of [here.date, addDays(here.date, -1)]) {
    const start = dayNo(date) * day + minutesOf(dinnerTime) + promptDelay
    const end = (dayNo(date) + 1) * day + promptEnds
    if (at >= start && at < end) return date
  }
  return null
}

export function needsRating(slot: Slot | undefined): slot is Slot {
  if (!slot?.main) return false
  return slot.main.rating == null || (slot.side !== null && slot.side.rating == null)
}
