import type { Plan } from './api'
import { addDays, dayHeading, dayNo, daysBetween, shortDate, weekdayName } from './dates'
import { dinnerOn, firstDate, lastDate, skippedByOther, sortDinners } from './plans'
import { emptyDinner } from './planner'
import { PROMPT_DAYS } from './ratingPrompt'
import type { Dinner, Recipe } from './types'

export type Adjusted = { dinners: Dinner[]; moved: number[] } | { refused: string }

const at = (dinner: Dinner, date: string): Dinner => ({ ...dinner, date, day: dayNo(date) })

/** A draft plan from today on is the only kind of dinner that can move. */
export const canAdjust = (plan: Plan, date: string, today: string) => plan.status === 'draft' && date >= today

export type MoveChoice = { date: string; dish: string | null; ok: boolean }

/** Every date a dinner can move to: free dates from today on, or another dinner in the same plan to swap with. */
export function moveChoices(plans: Plan[], plan: Plan, from: string, today: string, days: number): MoveChoice[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i)
    const hit = dinnerOn(plans, date)
    if (!hit) return { date, dish: null, ok: !skippedByOther(plans, plan, date) }
    const same = hit.plan.id === plan.id && date !== from
    return { date, dish: hit.dinner.main?.name ?? null, ok: same && canAdjust(plan, date, today) }
  })
}

/** Moves a dinner to a free date, or swaps dishes with the dinner already on that date in the same plan. */
export function moveDinner(plans: Plan[], plan: Plan, from: string, to: string, today: string): Adjusted {
  const dinner = plan.dinners.find((s) => s.date === from)
  if (!dinner || from === to) return { refused: 'Vælg en anden dag.' }
  if (!canAdjust(plan, from, today) || to < today) return { refused: 'Kan ikke flyttes.' }
  const other = plan.dinners.find((s) => s.date === to)
  if (other) {
    const dinners = plan.dinners.map((s) => (s === dinner ? at(other, from) : s === other ? at(dinner, to) : s))
    return { dinners: sortDinners(dinners), moved: [dinner.day, other.day] }
  }
  if (dinnerOn(plans, to) || skippedByOther(plans, plan, to)) return { refused: `${shortDate(to)} er i en anden madplan.` }
  return { dinners: sortDinners(plan.dinners.map((s) => (s === dinner ? at(s, to) : s))), moved: [dayNo(to)] }
}

export type Moves = { moves: [string, string][] } | { refused: string }

/**
 * Where each dinner goes when one is dragged onto another day. Onto a dinner, the dinners in between shift one
 * dinner day toward the origin and keep their order; free evenings stay free. Onto a free day, it is a plain move.
 */
export function reorderMoves(plans: Plan[], plan: Plan, from: string, to: string, today: string): Moves {
  if (!plan.dinners.some((s) => s.date === from) || from === to) return { refused: 'Vælg en anden dag.' }
  if (!canAdjust(plan, from, today) || to < today) return { refused: 'Kan ikke flyttes.' }
  if (!plan.dinners.some((s) => s.date === to)) {
    if (dinnerOn(plans, to) || skippedByOther(plans, plan, to)) return { refused: `${shortDate(to)} er i en anden madplan.` }
    return { moves: [[from, to]] }
  }
  const [lo, hi] = from < to ? [from, to] : [to, from]
  const dates = plan.dinners.map((s) => s.date).filter((d) => d >= lo && d <= hi).sort()
  const order = dates.filter((d) => d !== from)
  if (from < to) order.push(from)
  else order.unshift(from)
  return { moves: order.map((d, i) => [d, dates[i]]) }
}

export function reorderDinners(plans: Plan[], plan: Plan, from: string, to: string, today: string): Adjusted {
  const r = reorderMoves(plans, plan, from, to, today)
  if ('refused' in r) return r
  const dateOf = new Map(r.moves)
  const dinners = plan.dinners.map((s) => (dateOf.has(s.date) ? at(s, dateOf.get(s.date)!) : s))
  return { dinners: sortDinners(dinners), moved: r.moves.map(([, d]) => dayNo(d)) }
}

/** Removes a free evening inside the plan: every later dinner comes one day earlier, so the plan ends a day sooner. */
export function closeGap(plan: Plan, date: string, today: string): Adjusted {
  if (!canAdjust(plan, date, today)) return { refused: 'Kan ikke fjernes.' }
  if (plan.dinners.some((s) => s.date === date) || date < firstDate(plan) || date > lastDate(plan)) return { refused: 'Ingen tom dag.' }
  const next = plan.dinners.map((s) => (s.date > date ? at(s, addDays(s.date, -1)) : s))
  return { dinners: sortDinners(next), moved: next.filter((s) => s.date >= date).map((s) => s.day) }
}

/**
 * Pushes a dinner and every later one in the plan to the next dinner day. Free evenings inside the plan are
 * deliberate, so they stay free; the last dinner goes to the day after the plan, which then grows by a day.
 */
/** Skub en dag moves a dinner to the plan's next dinner date, or past the plan's last date when it is the last. */
export function pushTarget(plan: Plan, from: string): string {
  const next = sortDinners(plan.dinners).find((s) => s.date > from)
  return next ? next.date : addDays(lastDate(plan), 1)
}

/** The dinners Skub en dag moves, as a range of weekdays before and after: "tir-tor → ons-fre". */
export function pushHint(plan: Plan, from: string): string {
  const last = lastDate(plan)
  const span = (a: string, b: string) => (a === b ? weekdayName(a) : `${weekdayName(a)}-${weekdayName(b)}`)
  return `${span(from, last)} → ${span(pushTarget(plan, from), addDays(last, 1))}`
}

export function pushDinners(plans: Plan[], plan: Plan, from: string, today: string): Adjusted {
  const dinners = sortDinners(plan.dinners)
  const i = dinners.findIndex((s) => s.date === from)
  if (i < 0 || !canAdjust(plan, from, today)) return { refused: 'Kan ikke skubbes.' }
  const after = addDays(lastDate(plan), 1)
  const hit = dinnerOn(plans, after)
  if ((hit && hit.plan.id !== plan.id) || skippedByOther(plans, plan, after)) return { refused: `${dayHeading(after)} er i næste madplan.` }
  const dates = dinners.map((s) => s.date)
  const next = dinners.map((s, j) => (j < i ? s : at(s, dates[j + 1] ?? after)))
  return { dinners: next, moved: next.slice(i).map((s) => s.day) }
}

/** When this person last rated each dish, as a Copenhagen date. */
export type RatedOn = ReadonlyMap<string, string>

/** A dish counts as eaten at a dinner when it was rated on or after that dinner's date; a rating with no known date counts too. */
const ratedSince = (r: Recipe | null, date: string, ratedOn: RatedOn) => {
  if (!r || (r.rating == null && !r.review_deleted)) return false
  const on = ratedOn.get(r.id)
  return on === undefined || on >= date
}

const inMissedWindow = (date: string, today: string) => date < today && daysBetween(date, today) <= PROMPT_DAYS

/** A dinner of the past week with no dish rated since: the family may not have made it. */
export const isMissed = (dinner: Dinner, today: string, ratedOn: RatedOn) =>
  inMissedWindow(dinner.date, today) && Boolean(dinner.main) && !ratedSince(dinner.main, dinner.date, ratedOn) && !ratedSince(dinner.side, dinner.date, ratedOn)

export type Pushed = { changes: { plan: Plan; dinners: Dinner[] }[]; moves: [string, string][] } | { refused: string }

/**
 * Moves every dinner of `plan` from `date` on to its next dinner day; the last one takes the day after the plan.
 * When a draft plan starts that day, it is shifted the same way first; a ready one refuses.
 */
function shiftFrom(plans: Plan[], plan: Plan, date: string, out: Map<Plan, Dinner[]>, moves: [string, string][]): string | null {
  const dinners = sortDinners(plan.dinners)
  const i = dinners.findIndex((s) => s.date === date)
  const after = addDays(lastDate(plan), 1)
  const hit = dinnerOn(plans, after)
  if (hit && hit.plan.id !== plan.id) {
    if (hit.plan.status !== 'draft') return `${dayHeading(after)} er i en låst madplan.`
    const refused = shiftFrom(plans, hit.plan, after, out, moves)
    if (refused) return refused
  } else if (skippedByOther(plans, plan, after)) return `${dayHeading(after)} er i næste madplan.`
  const dates = dinners.map((s) => s.date)
  dates.slice(i).forEach((d, k) => moves.push([d, dates[i + k + 1] ?? after]))
  out.set(plan, dinners.map((s, j) => (j < i ? s : at(s, dates[j + 1] ?? after))))
  return null
}

/**
 * Skub en dag on a missed dinner: it lands on `start` (today, or tomorrow once tonight is eaten), and the dinner
 * there and every later one go to the next dinner day, on into following draft plans. Past dinners in between stay.
 * The changes come latest plan first, the order that never puts two dinners on one date while saving.
 */
export function pushMissed(plans: Plan[], plan: Plan, from: string, start: string, today: string): Pushed {
  const dinner = plan.dinners.find((s) => s.date === from)
  if (!dinner?.main || !inMissedWindow(from, today) || start < today) return { refused: 'Kan ikke skubbes.' }
  if (plan.status !== 'draft') return { refused: 'Redigér madplanen først.' }
  const out = new Map<Plan, Dinner[]>()
  const moves: [string, string][] = [[from, start]]
  const hit = dinnerOn(plans, start)
  if (hit) {
    const holder = hit.plan.id === plan.id ? plan : hit.plan
    if (holder.status !== 'draft') return { refused: `${dayHeading(start)} er i en låst madplan.` }
    const refused = shiftFrom(plans, holder, start, out, moves)
    if (refused) return { refused }
  } else if (skippedByOther(plans, plan, start)) return { refused: `${dayHeading(start)} er i en anden madplan.` }
  out.set(plan, (out.get(plan) ?? plan.dinners).map((s) => (s === dinner ? at(s, start) : s)))
  const changes = [...out].map(([p, dinners]) => ({ plan: p, dinners: sortDinners(dinners) })).sort((a, b) => firstDate(b.plan).localeCompare(firstDate(a.plan)))
  return { changes, moves }
}

/** The dinners a missed dinner's Skub en dag moves, before and after: "ons-tor → i dag-fre". */
export function missedHint(r: Pushed, today: string): string | undefined {
  if ('refused' in r) return undefined
  const [[from, start], ...rest] = r.moves
  const name = (d: string) => (d === today ? 'i dag' : d === addDays(today, 1) ? 'i morgen' : weekdayName(d))
  const span = (a: string, b?: string) => (!b || a === b ? name(a) : `${name(a)}-${daysBetween(a, b) >= 7 ? shortDate(b) : name(b)}`)
  const last = [...rest].sort((a, b) => a[0].localeCompare(b[0])).at(-1)
  return `${span(from, last?.[0])} → ${span(start, last?.[1])}`
}

/** The plan a dinner on a free date joins: the one whose span holds it, or else the nearest earlier one. */
export function planForDate(plans: Plan[], date: string): Plan | null {
  const withDinners = plans.filter((p) => p.dinners.length)
  const holding = withDinners.filter((p) => firstDate(p) <= date && lastDate(p) >= date)
  if (holding.length) return holding.reduce((a, b) => (firstDate(b) > firstDate(a) ? b : a))
  const earlier = withDinners.filter((p) => lastDate(p) < date)
  if (!earlier.length) return null
  return earlier.reduce((a, b) => (lastDate(b) > lastDate(a) ? b : a))
}

/** Adds empty dinners on the given free dates; the planner fills them. */
export function addDates(plans: Plan[], plan: Plan, dates: string[], today: string): Adjusted {
  if (plan.status !== 'draft') return { refused: 'Redigér madplanen først.' }
  for (const date of dates) {
    if (date < today) return { refused: 'Dagen er gået.' }
    if (dinnerOn(plans, date)) return { refused: `${dayHeading(date)} har allerede en middag.` }
    if (skippedByOther(plans, plan, date)) return { refused: `${dayHeading(date)} er fri i en anden madplan.` }
  }
  const added = dates.map((d) => emptyDinner(dayNo(d)))
  return { dinners: sortDinners([...plan.dinners, ...added]), moved: added.map((s) => s.day) }
}

/** The free dates right after the plan's last dinner, never before today; a plan does not grow into the next one. */
export function addDaysAfter(plans: Plan[], plan: Plan, n: number, today: string): Adjusted {
  const last = lastDate(plan)
  const first = last && last >= today ? addDays(last, 1) : today
  const dates = Array.from({ length: n }, (_, i) => addDays(first, i))
  const blocked = dates.findIndex((d) => dinnerOn(plans, d) || skippedByOther(plans, plan, d))
  if (blocked === 0) return { refused: `${dayHeading(first)} er i næste madplan.` }
  return addDates(plans, plan, blocked < 0 ? dates : dates.slice(0, blocked), today)
}

/** The date right before the plan's first dinner, when it is still ahead and no other plan has a dinner on it. */
export function freeDayBefore(plans: Plan[], plan: Plan, today: string): string | null {
  const first = firstDate(plan)
  if (!first || plan.status !== 'draft') return null
  const date = addDays(first, -1)
  return date >= today && !dinnerOn(plans, date) && !skippedByOther(plans, plan, date) ? date : null
}

export function addDayBefore(plans: Plan[], plan: Plan, today: string): Adjusted {
  const date = freeDayBefore(plans, plan, today)
  if (!date) return { refused: 'Kan ikke tilføje en dag før.' }
  return addDates(plans, plan, [date], today)
}

export const removeDinner = (plan: Plan, date: string): Dinner[] => plan.dinners.filter((s) => s.date !== date)

