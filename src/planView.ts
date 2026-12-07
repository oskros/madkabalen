import type { Plan } from './api'
import { categoryOf, type Category } from './category'
import { awaitingCheck, buildRows, onList, type ListItem } from './lists'
import { firstDate, lastDate, ratedCount } from './plans'
import { displayName } from './recipeText'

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
  | { kind: 'missing' }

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
    return { kind: 'missing' }
  }
  if (!open.length) return { kind: 'empty' }
  if (open.length === 1 && hasPast === null) return { kind: 'loading' }
  const overview = open.length > 1 || hasPast === true
  const current = currentPlan(open, today)!
  if (asked) return { kind: 'plan', plan: asked, back: overview, redirect: false }
  if (param === overviewParam) return overview ? { kind: 'overview' } : { kind: 'plan', plan: current, back: false, redirect: false }
  return { kind: 'plan', plan: current, back: overview, redirect: overview && Boolean(current.id) }
}

export type OverviewDay = { day: number; date: string; dish: string | null; cat: Category; today: boolean; past: boolean }

export type OverviewRow = {
  id: string
  first: string
  last: string
  dinners: number
  ready: boolean
  rate: boolean
  rated: number
  total: number
  notes: string[]
  days: OverviewDay[]
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** What is left to buy for a ready plan, from its lines on the family's shopping list. */
export function shoppingNotes(planId: string, items: ListItem[]): string[] {
  const mine = items.filter((i) => i.plan_id === planId && i.cleared_at === null)
  if (!mine.length) return []
  const rows = (keep: (i: ListItem) => boolean) => buildRows(items.filter((i) => i.cleared_at === null && keep(i)), true).filter((r) => r.parts.some((p) => p.plan_id === planId))
  const left = rows(onList).filter((r) => !r.checked).length
  const fresh = rows(awaitingCheck).length
  if (!left && !fresh) return ['Alt købt']
  return [...(left ? [`${count(left, 'vare', 'varer')} mangler`] : []), ...(fresh ? [count(fresh, 'ny vare', 'nye varer')] : [])]
}

function planNotes(plan: Plan, today: string, items: ListItem[]): string[] {
  const { rated, total } = ratedCount(plan)
  if (lastDate(plan) < today) return total === 0 ? [] : [rated === total ? 'Alle bedømt' : `${rated} af ${total} bedømt`]
  if (plan.status !== 'locked') return ['Ikke klar endnu']
  return plan.id ? shoppingNotes(plan.id, items) : []
}

/** `items` are the lines on the family's shopping list, where a ready plan puts what it needs. */
export function overviewRows(plans: Plan[], pendingDates: Set<string>, today = '', items: ListItem[] = []): OverviewRow[] {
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
      notes: today ? planNotes(p, today, items) : [],
      days: p.slots.map((s) => ({
        day: s.day,
        date: s.date,
        dish: s.main ? displayName(s.main.name) : null,
        cat: s.main ? categoryOf(s.main) : 'other',
        today: s.date === today,
        past: s.date < today,
      })),
    }))
}
