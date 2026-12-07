import type { Plan } from './api'
import { firstDate, lastDate, ratedCount } from './plans'

export const overviewParam = 'planer'
export const planHash = (id: string) => `#madplan/${id}`
export const overviewHash = `#madplan/${overviewParam}`

/** The plan holding today, else the next upcoming one, else the most recent past one. */
export function currentPlan(plans: Plan[], today: string): Plan | null {
  const dated = plans.filter((p) => p.slots.length)
  const holding = dated.find((p) => firstDate(p) <= today && lastDate(p) >= today)
  if (holding) return holding
  const next = dated.filter((p) => firstDate(p) > today).sort((a, b) => firstDate(a).localeCompare(firstDate(b)))[0]
  if (next) return next
  return dated.filter((p) => lastDate(p) < today).sort((a, b) => lastDate(b).localeCompare(lastDate(a)))[0] ?? null
}

export type PlanView =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'overview' }
  | { kind: 'plan'; plan: Plan; back: boolean; redirect: boolean }
  | { kind: 'missing'; to: string }

/**
 * An overview is only worth a step when there is more than one plan to choose from, counting past plans.
 * `past` is the asked plan when it is not an open one: undefined while it loads, null when it is gone.
 */
export function planView(open: Plan[], param: string | undefined, loaded: boolean, today: string, hasPast: boolean | null, past?: Plan | null): PlanView {
  if (!loaded) return { kind: 'loading' }
  const asked = param === undefined || param === overviewParam ? undefined : open.find((p) => p.id === param)
  if (param !== undefined && param !== overviewParam && !asked) {
    if (past === undefined) return { kind: 'loading' }
    if (past) return { kind: 'plan', plan: past, back: true, redirect: false }
    return { kind: 'missing', to: open.length > 1 ? overviewHash : '#madplan' }
  }
  if (!open.length) return { kind: 'empty' }
  if (open.length === 1 && hasPast === null) return { kind: 'loading' }
  const overview = open.length > 1 || hasPast === true
  const current = currentPlan(open, today)!
  if (asked) return { kind: 'plan', plan: asked, back: overview, redirect: false }
  if (param === overviewParam) return overview ? { kind: 'overview' } : { kind: 'plan', plan: current, back: false, redirect: false }
  return { kind: 'plan', plan: current, back: overview, redirect: overview && Boolean(current.id) }
}

export type OverviewRow = { id: string; first: string; last: string; dinners: number; ready: boolean; rate: boolean; rated: number; total: number }

export function overviewRows(plans: Plan[], pendingDates: Set<string>): OverviewRow[] {
  return plans
    .filter((p): p is Plan & { id: string } => Boolean(p.id) && p.slots.length > 0)
    .map((p) => ({
      id: p.id,
      first: firstDate(p),
      last: lastDate(p),
      dinners: p.slots.length,
      ready: p.status === 'locked',
      rate: p.slots.some((s) => pendingDates.has(s.date)),
      ...ratedCount(p),
    }))
}
