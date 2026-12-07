import type { Plan } from './api'
import { addDays, dayNo, shortDate } from './dates'
import { dinnerOn, firstDate, lastDate, sortSlots } from './plans'
import { emptySlot } from './planner'
import type { Slot } from './types'

export type Adjusted = { slots: Slot[]; moved: number[] } | { refused: string }

const at = (slot: Slot, date: string): Slot => ({ ...slot, date, day: dayNo(date) })

/** A draft plan from today on is the only kind of dinner that can move. */
export const canAdjust = (plan: Plan, date: string, today: string) => plan.status === 'draft' && date >= today

export type MoveChoice = { date: string; dish: string | null; ok: boolean }

/** Every date a dinner can move to: free dates from today on, or another dinner in the same plan to swap with. */
export function moveChoices(plans: Plan[], plan: Plan, from: string, today: string, days: number): MoveChoice[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i)
    const hit = dinnerOn(plans, date)
    if (!hit) return { date, dish: null, ok: true }
    const same = hit.plan.id === plan.id && date !== from
    return { date, dish: hit.slot.main?.name ?? null, ok: same && canAdjust(plan, date, today) }
  })
}

/** Moves a dinner to a free date, or swaps dishes with the dinner already on that date in the same plan. */
export function moveDinner(plans: Plan[], plan: Plan, from: string, to: string, today: string): Adjusted {
  const slot = plan.slots.find((s) => s.date === from)
  if (!slot || from === to) return { refused: 'Vælg en anden dag.' }
  if (!canAdjust(plan, from, today) || to < today) return { refused: 'Kan ikke flyttes.' }
  const other = plan.slots.find((s) => s.date === to)
  if (other) {
    const slots = plan.slots.map((s) => (s === slot ? at(other, from) : s === other ? at(slot, to) : s))
    return { slots: sortSlots(slots), moved: [slot.day, other.day] }
  }
  if (dinnerOn(plans, to)) return { refused: `${shortDate(to)} er i en anden madplan.` }
  return { slots: sortSlots(plan.slots.map((s) => (s === slot ? at(s, to) : s))), moved: [dayNo(to)] }
}

/**
 * Pushes a dinner and every later one in the plan to the next dinner day. Free evenings inside the plan are
 * deliberate, so they stay free; the last dinner goes to the day after the plan, which then grows by a day.
 */
export function pushDay(plans: Plan[], plan: Plan, from: string, today: string): Adjusted {
  const slots = sortSlots(plan.slots)
  const i = slots.findIndex((s) => s.date === from)
  if (i < 0 || !canAdjust(plan, from, today)) return { refused: 'Kan ikke skubbes.' }
  const after = addDays(lastDate(plan), 1)
  const hit = dinnerOn(plans, after)
  if (hit && hit.plan.id !== plan.id) return { refused: `${capital(shortDate(after))} er i næste madplan.` }
  const dates = slots.map((s) => s.date)
  const next = slots.map((s, j) => (j < i ? s : at(s, dates[j + 1] ?? after)))
  return { slots: next, moved: next.slice(i).map((s) => s.day) }
}

/** The plan a dinner on a free date joins: the one whose span holds it, or else the nearest earlier one. */
export function planForDate(plans: Plan[], date: string): Plan | null {
  const withDinners = plans.filter((p) => p.slots.length)
  const holding = withDinners.filter((p) => firstDate(p) <= date && lastDate(p) >= date)
  if (holding.length) return holding.reduce((a, b) => (firstDate(b) > firstDate(a) ? b : a))
  const earlier = withDinners.filter((p) => lastDate(p) < date)
  if (!earlier.length) return null
  return earlier.reduce((a, b) => (lastDate(b) > lastDate(a) ? b : a))
}

/** Adds empty dinners on the given free dates; the planner fills them. */
export function addDates(plans: Plan[], plan: Plan, dates: string[], today: string): Adjusted {
  if (plan.status !== 'draft') return { refused: 'Ret i madplanen først.' }
  for (const date of dates) {
    if (date < today) return { refused: 'Dagen er gået.' }
    if (dinnerOn(plans, date)) return { refused: `${capital(shortDate(date))} har allerede en middag.` }
  }
  const added = dates.map((d) => emptySlot(dayNo(d)))
  return { slots: sortSlots([...plan.slots, ...added]), moved: added.map((s) => s.day) }
}

/** The free dates right after the plan's last dinner, never before today; a plan does not grow into the next one. */
export function moreDays(plans: Plan[], plan: Plan, n: number, today: string): Adjusted {
  const last = lastDate(plan)
  const first = last && last >= today ? addDays(last, 1) : today
  const dates = Array.from({ length: n }, (_, i) => addDays(first, i))
  const blocked = dates.findIndex((d) => dinnerOn(plans, d))
  if (blocked === 0) return { refused: `${capital(shortDate(first))} er i næste madplan.` }
  return addDates(plans, plan, blocked < 0 ? dates : dates.slice(0, blocked), today)
}

export const removeDinner = (plan: Plan, date: string): Slot[] => plan.slots.filter((s) => s.date !== date)

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
