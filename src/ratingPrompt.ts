import { copenhagenNow, dayHeading, dayNo, daysBetween } from './dates'
import type { Recipe, Slot } from './types'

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

const unrated = (r: Recipe) => r.rating == null && !r.review_deleted

export function needsRating(slot: Slot | undefined): slot is Slot {
  if (!slot?.main) return false
  return unrated(slot.main) || (slot.side !== null && unrated(slot.side))
}

export const historyDays = 30
export const historyMax = 20

export type RatingEntry = { slot: Slot; unread: boolean }

/**
 * Rating notifications, newest first. A dinner is asked about for a week; after that the taste is too far gone to rate from the card, and older dinners are rated from past plans.
 * A prompt the person has seen stays, greyed out, until dismissed or a month has passed, also once rated.
 */
export function ratingEntries(dinners: Slot[], dismissed: Set<string>, seen: Set<string>, now: Date, dinnerTime: string): RatingEntry[] {
  const today = dayNo(copenhagenNow(now).date)
  const fresh = (s: Slot) => today - dayNo(s.date) <= promptDays
  return dinners
    .filter((s) => s.main && !dismissed.has(s.date) && isDue(s.date, now, dinnerTime))
    .filter((s) => fresh(s) || (seen.has(s.date) && today - dayNo(s.date) <= historyDays))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, historyMax)
    .map((slot) => ({ slot, unread: fresh(slot) && needsRating(slot) && !seen.has(slot.date) }))
}

export function dinnerDay(date: string, today: string): string {
  const ago = daysBetween(date, today)
  if (ago <= 0) return 'I aften'
  if (ago === 1) return 'I går'
  return dayHeading(date)
}

export type BellItem = { kind: 'news' } | { kind: 'rate'; entry: RatingEntry }

/** Unread news leads the bell; once read it takes its place by release date among the dinners, newest first. */
export function bellItems(news: { date: string; unread: boolean } | null, ratings: RatingEntry[]): BellItem[] {
  const rates: BellItem[] = ratings.map((entry) => ({ kind: 'rate', entry }))
  if (!news) return rates
  const at = news.unread ? 0 : ratings.findIndex((e) => e.slot.date < news.date)
  const i = at < 0 ? rates.length : at
  return [...rates.slice(0, i), { kind: 'news' }, ...rates.slice(i)]
}
