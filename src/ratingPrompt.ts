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

/** A dinner shows its stars once all of it is rated. */
export const shownRating = (dinner: Dinner, recipe: Recipe | null): number | null => (needsRating(dinner) ? null : recipe?.rating ?? null)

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

export type RateDinner = { date: string; dishes: { recipe: Recipe; side: boolean }[] }

/** The dishes the bell still asks about, newest dinner first; a dish leaves once anyone in the family has rated it, except one rated from the bell while it is open. */
export function dishesToRate(entries: RatingEntry[], keep: ReadonlySet<string> = new Set()): RateDinner[] {
  return entries
    .map(({ dinner }) => ({
      date: dinner.date,
      dishes: [{ recipe: dinner.main, side: false }, { recipe: dinner.side, side: true }]
        .filter((d): d is { recipe: Recipe; side: boolean } => d.recipe !== null && (unrated(d.recipe) || keep.has(d.recipe.id))),
    }))
    .filter((d) => d.dishes.length > 0)
}
