import { copenhagenNow, dayHeading, dayNo, daysBetween, MINUTES_PER_DAY } from './dates'
import type { Recipe, Dinner } from './types'
import { localMinutes, minutesOf, RATING_DELAY } from '../supabase/functions/send-reminders/reminders'

export const PROMPT_DAYS = 7

/** A dinner is asked about from two hours after the household's dinner time. */
export function isDue(date: string, now: Date, dinnerTime: string): boolean {
  return localMinutes(now) >= dayNo(date) * MINUTES_PER_DAY + minutesOf(dinnerTime) + RATING_DELAY
}

const unrated = (r: Recipe) => r.rating == null && !r.review_deleted

export function needsRating(dinner: Dinner | undefined): dinner is Dinner {
  if (!dinner?.main) return false
  return unrated(dinner.main) || (dinner.side !== null && unrated(dinner.side))
}

export const HISTORY_DAYS = 30
export const HISTORY_MAX = 20

export type RatingEntry = { dinner: Dinner; unread: boolean }

/**
 * Rating notifications, newest first. A dinner is asked about for a week; after that the taste is too far gone to rate from the card, and older dinners are rated from past plans.
 * A prompt the person has seen stays, greyed out, until dismissed or a month has passed, also once rated.
 */
export function ratingEntries(dinners: Dinner[], dismissed: Set<string>, seen: Set<string>, now: Date, dinnerTime: string): RatingEntry[] {
  const today = dayNo(copenhagenNow(now).date)
  const fresh = (s: Dinner) => today - dayNo(s.date) <= PROMPT_DAYS
  return dinners
    .filter((s) => s.main && !dismissed.has(s.date) && isDue(s.date, now, dinnerTime))
    .filter((s) => fresh(s) || (seen.has(s.date) && today - dayNo(s.date) <= HISTORY_DAYS))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, HISTORY_MAX)
    .map((dinner) => ({ dinner, unread: fresh(dinner) && needsRating(dinner) && !seen.has(dinner.date) }))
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
  const at = news.unread ? 0 : ratings.findIndex((e) => e.dinner.date < news.date)
  const i = at < 0 ? rates.length : at
  return [...rates.slice(0, i), { kind: 'news' }, ...rates.slice(i)]
}
