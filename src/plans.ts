import type { Plan } from './api'
import { addDays, dayNo, datesBetween, daysBetween } from './dates'
import type { Dinner } from './types'
import { needsRating } from './ratingPrompt'
import { NEIGHBOUR_DAYS } from '../supabase/functions/_shared/planning'
import { count } from './text'

/** A ready plan ("Klar") is stored with status 'locked'. */
export const isReady = (p: Pick<Plan, 'status'>) => p.status === 'locked'

/** A proposal never saved can be discarded for good; once saved, even while being edited again, it goes to the trash. */
export const isDiscardable = (p: Pick<Plan, 'status' | 'savedOnce'>) => p.status === 'draft' && !p.savedOnce

export const markSaved = <P extends Pick<Plan, 'status' | 'savedOnce'>>(p: P): P & { savedOnce: boolean } => ({ ...p, savedOnce: Boolean(p.savedOnce) || isReady(p) })

export const firstDate = (p: Plan) => p.dinners[0]?.date ?? ''
export const lastDate = (p: Plan) => p.dinners[p.dinners.length - 1]?.date ?? ''

/** The retry wins only when it misses fewer evenings than the first try. */
export const fewerMisses = <T>(first: T, retry: T, misses: (x: T) => number): T => (misses(retry) < misses(first) ? retry : first)

export const sortDinners = (dinners: Dinner[]) => [...dinners].sort((a, b) => a.day - b.day)

/** A draft holds no kept dinners: "Nye forslag" redoes every evening that is still ahead. */
export const draftDinners = (p: Pick<Plan, 'status' | 'dinners'>) => (p.status === 'draft' ? p.dinners.map((s) => (s.kept ? { ...s, kept: false } : s)) : p.dinners)
export const sortPlans = (plans: Plan[]) => [...plans].sort((a, b) => firstDate(a).localeCompare(firstDate(b)))

export const isOpenPlan = (p: Plan, today: string) => p.dinners.length > 0 && lastDate(p) >= today
export const isPast = (date: string, today: string) => date < today

export type PlanRow = { date: string; dinner: Dinner | null }

/** Every date from the plan's first to its last dinner; dates without a dinner are deliberate free evenings. */
export function planRows(plan: Plan): PlanRow[] {
  if (!plan.dinners.length) return []
  const byDate = new Map(plan.dinners.map((s) => [s.date, s]))
  return datesBetween(firstDate(plan), lastDate(plan)).map((date) => ({ date, dinner: byDate.get(date) ?? null }))
}

const nextPlan = (plans: Plan[], today: string) => sortPlans(plans.filter((p) => p.dinners.length && firstDate(p) >= today))[0]

/**
 * A free day before the next plan was left out on purpose when no other plan has a dinner from the day after that
 * plan was made up to that day. A gap after another plan's dinners stays a gap between plans.
 */
function beforeNextPlan(plans: Plan[], date: string, today: string): boolean {
  const next = nextPlan(plans, today)
  if (!next || date < today || date >= firstDate(next) || dinnerOn(plans, date)) return false
  const after = addDays(next.createdOn ?? today, 1)
  return !plans.some((p) => p !== next && p.dinners.some((s) => s.date >= after && s.date < date))
}

/** A free day was skipped on purpose when it lies strictly between a plan's first and last dinner, or, counting from today, before the next plan. */
export function isSkipped(plans: Plan[], date: string, today?: string): boolean {
  if (dinnerOn(plans, date)) return false
  if (plans.some((p) => firstDate(p) < date && date < lastDate(p))) return true
  return today !== undefined && beforeNextPlan(plans, date, today)
}

/** The free days before the plan that count as skipped, from today or from tomorrow once tonight is eaten. */
export function leadingRows(plans: Plan[], plan: Plan, today: string, eaten: boolean): PlanRow[] {
  const first = firstDate(plan)
  const from = eaten ? addDays(today, 1) : today
  const next = nextPlan(plans, today)
  if (!first || !next || (next !== plan && (plan.id === null || next.id !== plan.id)) || from >= first || !beforeNextPlan(plans, addDays(first, -1), today)) return []
  return datesBetween(from, addDays(first, -1)).map((date) => ({ date, dinner: null }))
}

/** A free date inside another plan; no dinner may land there. The days before a plan stay open to an explicit pick. */
export function skippedByOther(plans: Plan[], plan: Plan, date: string): boolean {
  return !dinnerOn(plans, date) && isSkipped(plans.filter((p) => p.id !== plan.id), date)
}

/** A new plan starts on the first day that has no dinner and no plan skipped: from today, or from tomorrow once tonight is eaten. */
export function defaultStart(plans: Plan[], today: string, eaten = false): string {
  let date = eaten ? addDays(today, 1) : today
  while (dinnerOn(plans, date) || isSkipped(plans, date, today)) date = addDays(date, 1)
  return date
}

function afterLastDinner(plans: Plan[], today: string): string {
  const last = plans.flatMap((p) => p.dinners.map((s) => s.date)).sort().at(-1)
  return last && last >= today ? addDays(last, 1) : today
}

export function dinnerOn(plans: Plan[], date: string): { plan: Plan; dinner: Dinner } | null {
  for (const plan of plans) {
    const dinner = plan.dinners.find((s) => s.date === date)
    if (dinner) return { plan, dinner }
  }
  return null
}

/** Other plans' dinners from a week before to a week after these dates, as kept dinners the planner must not change. */
export function contextFor(plans: Plan[], dates: string[], except: string | null, drop: string[] = []): Dinner[] {
  if (!dates.length) return []
  const sorted = [...dates].sort()
  const from = dayNo(sorted[0]) - NEIGHBOUR_DAYS
  const to = dayNo(sorted[sorted.length - 1]) + NEIGHBOUR_DAYS
  const skip = new Set([...dates, ...drop])
  return plans
    .filter((p) => p.id !== except)
    .flatMap((p) => p.dinners)
    .filter((s) => s.day >= from && s.day <= to && !skip.has(s.date))
    .map((s) => ({ ...s, kept: true }))
}

export type DateChoice = { date: string; taken: { dish: string | null; ready: boolean; past: boolean } | null; skipped: boolean }

export function dateStrip(plans: Plan[], from: string, days: number, today: string): DateChoice[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i)
    const hit = dinnerOn(plans, date)
    return {
      date,
      taken: hit ? { dish: hit.dinner.main?.name ?? null, ready: isReady(hit.plan), past: isPast(date, today) } : null,
      skipped: !hit && isSkipped(plans, date),
    }
  })
}

/** Dates a person can pick for a new plan: free ones not inside a plan, and taken ones only in a draft plan from today on. */
export const isPickable = (c: DateChoice) => !c.skipped && (!c.taken || (!c.taken.ready && !c.taken.past))

export function ratedCount(plan: Plan): { rated: number; total: number } {
  const mains = plan.dinners.filter((s) => s.main)
  return { rated: mains.filter((s) => !needsRating(s)).length, total: mains.length }
}

/** The dinners up to now: tonight's counts once it is past dinner time, as its card then asks for a rating. */
export const ratedSoFar = (plan: Plan, today: string, eaten: boolean) =>
  ratedCount({ ...plan, dinners: plan.dinners.filter((s) => s.date < today || (s.date === today && eaten)) })

export const dinnersText = (n: number) => count(n, 'middag', 'middage')


/** Rows of at most `size` dinners, so a long plan wraps like weeks; free dates stay with the dinners around them. */
export function chunkRows(rows: PlanRow[], size: number): PlanRow[][] {
  const out: PlanRow[][] = []
  let current: PlanRow[] = []
  let dinners = 0
  for (const row of rows) {
    if (row.dinner && dinners === size) {
      out.push(current)
      current = []
      dinners = 0
    }
    current.push(row)
    if (row.dinner) dinners++
  }
  if (current.length) out.push(current)
  return out
}

export const STRIP_WEEKS = 2
export const MAX_DAYS = 28

/** The days a new plan can use: from today until four weeks after the last planned dinner, shown two weeks past the default start, then a week at a time. */
export function stripRange(plans: Plan[], today: string, extra: number, eaten = false) {
  const start = defaultStart(plans, today, eaten)
  const max = daysBetween(today, afterLastDinner(plans, today)) + MAX_DAYS
  const shown = Math.min(max, daysBetween(today, start) + 7 * STRIP_WEEKS + extra)
  return { start, shown, max }
}

/** Days whose main, side, staple or topping differ, as the swap toast counts them. */
export function changedDays(before: Dinner[], after: Dinner[]): number[] {
  const was = new Map(before.map((s) => [s.day, s]))
  return after.filter((s) => {
    const b = was.get(s.day)
    return !b || b.main?.id !== s.main?.id || b.side?.id !== s.side?.id || b.staple?.id !== s.staple?.id || b.topping?.id !== s.topping?.id
  }).map((s) => s.day)
}
