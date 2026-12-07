import type { Plan } from './api'
import { addDays, dayNo, datesBetween, datesFrom, daysBetween } from './dates'
import type { Slot } from './types'

export const firstDate = (p: Plan) => p.slots[0]?.date ?? ''
export const lastDate = (p: Plan) => p.slots[p.slots.length - 1]?.date ?? ''

export const sortSlots = (slots: Slot[]) => [...slots].sort((a, b) => a.day - b.day)
export const sortPlans = (plans: Plan[]) => [...plans].sort((a, b) => firstDate(a).localeCompare(firstDate(b)))

export const isOpenPlan = (p: Plan, today: string) => p.slots.length > 0 && lastDate(p) >= today
export const isPast = (date: string, today: string) => date < today

export type PlanRow = { date: string; slot: Slot | null }

/** Every date from the plan's first to its last dinner; dates without a dinner are deliberate free evenings. */
export function planRows(plan: Plan): PlanRow[] {
  if (!plan.slots.length) return []
  const byDate = new Map(plan.slots.map((s) => [s.date, s]))
  return datesBetween(firstDate(plan), lastDate(plan)).map((date) => ({ date, slot: byDate.get(date) ?? null }))
}

/** A new plan starts the day after the last planned dinner, never before today. */
export function defaultStart(plans: Plan[], today: string): string {
  const last = plans.flatMap((p) => p.slots.map((s) => s.date)).sort().at(-1)
  return last && last >= today ? addDays(last, 1) : today
}

export function dinnerOn(plans: Plan[], date: string): { plan: Plan; slot: Slot } | null {
  for (const plan of plans) {
    const slot = plan.slots.find((s) => s.date === date)
    if (slot) return { plan, slot }
  }
  return null
}

/** Other plans' dinners from a week before to a week after these dates, as kept dinners the planner must not change. */
export function contextFor(plans: Plan[], dates: string[], except: string | null, drop: string[] = []): Slot[] {
  if (!dates.length) return []
  const sorted = [...dates].sort()
  const from = dayNo(sorted[0]) - 7
  const to = dayNo(sorted[sorted.length - 1]) + 7
  const skip = new Set([...dates, ...drop])
  return plans
    .filter((p) => p.id !== except)
    .flatMap((p) => p.slots)
    .filter((s) => s.day >= from && s.day <= to && !skip.has(s.date))
    .map((s) => ({ ...s, locked: true }))
}

export type DateChoice = { date: string; taken: { dish: string | null; ready: boolean; past: boolean } | null }

export function dateStrip(plans: Plan[], from: string, days: number, today: string): DateChoice[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i)
    const hit = dinnerOn(plans, date)
    return {
      date,
      taken: hit ? { dish: hit.slot.main?.name ?? null, ready: hit.plan.status === 'locked', past: isPast(date, today) } : null,
    }
  })
}

/** Dates a person can pick for a new plan: free ones, and taken ones only in a draft plan from today on. */
export const canReplace = (c: DateChoice) => !c.taken || (!c.taken.ready && !c.taken.past)

export function ratedCount(plan: Plan): { rated: number; total: number } {
  const mains = plan.slots.filter((s) => s.main)
  return { rated: mains.filter((s) => s.main!.rating != null).length, total: mains.length }
}

export const dinnersText = (n: number) => (n === 1 ? '1 middag' : `${n} middage`)


/** Rows of at most `size` dinners, so a long plan wraps like weeks; free dates stay with the dinners around them. */
export function chunkRows(rows: PlanRow[], size: number): PlanRow[][] {
  const out: PlanRow[][] = []
  let current: PlanRow[] = []
  let dinners = 0
  for (const row of rows) {
    if (row.slot && dinners === size) {
      out.push(current)
      current = []
      dinners = 0
    }
    current.push(row)
    if (row.slot) dinners++
  }
  if (current.length) out.push(current)
  return out
}

export const stripWeeks = 2
export const maxDays = 28

/** The days a new plan can use: from today until four weeks after its default start, shown a week or two at a time. */
export function stripRange(plans: Plan[], today: string, extra: number) {
  const start = defaultStart(plans, today)
  const lead = daysBetween(today, start)
  const shown = Math.min(lead + maxDays, lead + 7 * stripWeeks + extra)
  return { start, shown, max: lead + maxDays }
}

export function initialPick(start: string, n = 7): string[] {
  return datesFrom(start, n)
}
