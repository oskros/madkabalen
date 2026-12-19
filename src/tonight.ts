import { copenhagenNow, daysBetween, dayHeading, shortDate, weekdayName } from './dates'
import type { PlanRow } from './plans'
import { isDue, needsRating } from './ratingPrompt'
import { cookMinutes, type Waits } from './prepTime'
import { capitalise } from './text'
import type { Dinner } from './types'
import { COOK_STEP, minutesOf } from '../supabase/functions/send-reminders/reminders'

const pad = (n: number) => String(n).padStart(2, '0')

/** When to start cooking, as the cook reminder says it; null when nothing is cooked at dinner time. */
export function startTime(dinner: Dinner, dinnerTime: string, waits: Record<string, Waits> = {}): string | null {
  const cook = cookMinutes(dinner, waits)
  if (!cook) return null
  const at = Math.floor((minutesOf(dinnerTime) - cook) / COOK_STEP) * COOK_STEP
  if (at < 0) return null
  return `${pad(Math.floor(at / 60))}.${pad(at % 60)}`
}

/** Tonight's dinner keeps its name until midnight; tomorrow's is named too. */
export function dayWhen(date: string, now: Date): 'I aften' | 'I morgen' | null {
  const d = daysBetween(copenhagenNow(now).date, date)
  return d === 0 ? 'I aften' : d === 1 ? 'I morgen' : null
}

/** How an evening is named wherever the plan shows it: I aften, I morgen, then "Fre 11.". */
export const dayTitle = (date: string, now: Date) => dayWhen(date, now) ?? dayHeading(date)

/** Before dinner, tonight says when to start; once the evening is over, it asks for a rating. */
export function tonightState(dinner: Dinner, now: Date, dinnerTime: string, waits: Record<string, Waits> = {}): { start: string | null; rate: boolean } {
  const { minutes } = copenhagenNow(now)
  return {
    start: minutes < minutesOf(dinnerTime) ? startTime(dinner, dinnerTime, waits) : null,
    rate: isDue(dinner.date, now, dinnerTime) && needsRating(dinner),
  }
}

export type PastDays = { rows: (PlanRow & { dinner: Dinner })[]; label: string; toRate: number }

/** The plan's dinners before today, folded into one row; tonight is never among them. */
export function pastDays(rows: PlanRow[], today: string): PastDays | null {
  const past = rows.filter((r): r is PlanRow & { dinner: Dinner } => r.date < today && Boolean(r.dinner))
  if (!past.length) return null
  const first = past[0].date
  const last = past[past.length - 1].date
  const label = first === last ? capitalise(weekdayName(first))
    : daysBetween(first, last) >= 7 ? `${dayHeading(first)}–${shortDate(last)}`
    : `${capitalise(weekdayName(first))}–${weekdayName(last)}`
  return { rows: past, label, toRate: past.filter((r) => needsRating(r.dinner)).length }
}
