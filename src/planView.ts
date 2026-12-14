import type { Plan } from './api'
import { categoryOf, type Category } from './category'
import { isPending, buildRows, toListCount, onList, type ListItem } from './shoppingLists'
import { firstDate, isReady, lastDate, ratedCount } from './plans'
import { displayName } from './recipeText'
import { stapleLabel } from '../supabase/functions/_shared/staples'
import { count } from './text'
import type { Dinner } from './types'
import type { DayLink } from '../supabase/functions/_shared/links'

export const OVERVIEW_PARAM = 'planer'
export const planHash = (id: string) => `#madplan/${id}`
export const OVERVIEW_HASH = `#madplan/${OVERVIEW_PARAM}`

/** The plan holding today, else the next upcoming one, else the most recent past one. */
export function currentPlan(plans: Plan[], today: string): Plan | null {
  const dated = plans.filter((p) => p.dinners.length)
  const holding = dated.find((p) => firstDate(p) <= today && lastDate(p) >= today)
  if (holding) return holding
  const next = dated.filter((p) => firstDate(p) > today).sort((a, b) => firstDate(a).localeCompare(firstDate(b)))[0]
  if (next) return next
  return dated.filter((p) => lastDate(p) < today).sort((a, b) => lastDate(b).localeCompare(lastDate(a)))[0] ?? null
}

/** The plan holding `date`: a locked plan before a draft, then the one starting last. */
export function planForDate(plans: Plan[], date: string): { plan: Plan & { id: string }; dinner: Dinner } | null {
  const hits = plans
    .filter((p): p is Plan & { id: string } => Boolean(p.id))
    .flatMap((plan) => plan.dinners.filter((d) => d.date === date).map((dinner) => ({ plan, dinner })))
    .sort((a, b) => Number(b.plan.status === 'locked') - Number(a.plan.status === 'locked') || firstDate(b.plan).localeCompare(firstDate(a.plan)))
  return hits[0] ?? null
}

/** What opens over a plan: a dish of a dinner, a dinner's rating, or just the dinner's day. */
export type DinnerRequest = { day: number; tab: 'main' | 'side' } | { rate: number } | { show: number }

export function dayLanding(dinner: Dinner, link: DayLink): DinnerRequest {
  if (link.rate && dinner.main) return { rate: dinner.day }
  if (link.recipe && dinner.side?.id === link.recipe) return { day: dinner.day, tab: 'side' }
  if (link.recipe && dinner.main) return { day: dinner.day, tab: 'main' }
  return { show: dinner.day }
}

/** Where a day link lands: the plan shown at once, what opens over it, and the hash that takes the link's place. */
export function dayTarget(plans: Plan[], link: DayLink): { plan: string | undefined; request: DinnerRequest | null; hash: string } {
  const hit = planForDate(plans, link.date)
  return hit ? { plan: hit.plan.id, request: dayLanding(hit.dinner, link), hash: planHash(hit.plan.id) } : { plan: undefined, request: null, hash: '#madplan' }
}

export type PlanView =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'overview' }
  | { kind: 'plan'; plan: Plan; back: boolean; redirect: boolean }
  | { kind: 'missing' }

/**
 * The app opens on the current plan, with the overview one step back, also when there is only one plan.
 * `past` is the asked plan when it is not an open one: undefined while it loads, null when it is gone.
 */
export function planView(open: Plan[], param: string | undefined, loaded: boolean, today: string, past?: Plan | null): PlanView {
  if (!loaded) return { kind: 'loading' }
  const asked = param === undefined || param === OVERVIEW_PARAM ? undefined : open.find((p) => p.id === param)
  if (param !== undefined && param !== OVERVIEW_PARAM && !asked) {
    if (past === undefined) return { kind: 'loading' }
    if (past) return { kind: 'plan', plan: past, back: true, redirect: false }
    return { kind: 'missing' }
  }
  if (!open.length) return { kind: 'empty' }
  if (param === OVERVIEW_PARAM) return { kind: 'overview' }
  if (asked) return { kind: 'plan', plan: asked, back: true, redirect: false }
  const current = currentPlan(open, today)!
  return { kind: 'plan', plan: current, back: true, redirect: Boolean(current.id) }
}

export type OverviewDay = {
  day: number
  date: string
  dish: string | null
  cat: Category
  side: string | null
  dishRating: number | null
  sideRating: number | null
  today: boolean
  past: boolean
}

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

/** What is left to buy for a ready plan, from its lines on the family's shopping list. */
export function shoppingNotes(planId: string, items: ListItem[]): string[] {
  const mine = items.filter((i) => i.plan_id === planId && i.cleared_at === null)
  if (!mine.length) return []
  const rows = (keep: (i: ListItem) => boolean) => buildRows(items.filter((i) => i.cleared_at === null && keep(i)), true).filter((r) => r.parts.some((p) => p.plan_id === planId))
  const left = rows(onList).filter((r) => !r.checked).length
  const pending = toListCount(rows(isPending))
  if (!left && !pending) return ['Alt købt']
  return [...(left ? [`${count(left, 'vare', 'varer')} mangler`] : []), ...(pending ? [count(pending, 'ny vare', 'nye varer')] : [])]
}

function planNotes(plan: Plan, today: string, items: ListItem[]): string[] {
  const { rated, total } = ratedCount(plan)
  if (lastDate(plan) < today) return total === 0 ? [] : [rated === total ? 'Alle bedømt' : `${rated} af ${total} bedømt`]
  if (!isReady(plan)) return []
  return plan.id ? shoppingNotes(plan.id, items) : []
}

/** `items` are the lines on the family's shopping list, where a ready plan puts what it needs. */
export function overviewRows(plans: Plan[], pendingDates: Set<string>, today = '', items: ListItem[] = []): OverviewRow[] {
  return plans
    .filter((p): p is Plan & { id: string } => Boolean(p.id) && p.dinners.length > 0)
    .map((p) => ({
      id: p.id,
      first: firstDate(p),
      last: lastDate(p),
      dinners: p.dinners.length,
      ready: isReady(p),
      rate: p.dinners.some((s) => pendingDates.has(s.date)),
      ...ratedCount(p),
      notes: today ? planNotes(p, today, items) : [],
      days: p.dinners.map((s) => ({
        day: s.day,
        date: s.date,
        dish: s.main ? displayName(s.main.name) : null,
        cat: s.main ? categoryOf(s.main) : 'other',
        side: s.side ? displayName(s.side.name) : s.staple && s.main ? stapleLabel(s.main, s.staple) : null,
        dishRating: s.main?.rating ?? null,
        sideRating: s.side?.rating ?? null,
        today: s.date === today,
        past: s.date < today,
      })),
    }))
}
