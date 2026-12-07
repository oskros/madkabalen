import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { dayNo } from './dates'
import { currentPlan, overviewRows, planView, shoppingNotes } from './planView'
import type { ListItem } from './lists'
import { defaultSettings, type Recipe, type Slot } from './types'

const dish = (id: string) => ({ id, name: id, rating: null, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [] }) as unknown as Recipe
const dinner = (date: string): Slot => ({ day: dayNo(date), date, main: dish(`r-${date}`), side: null, locked: false })
const plan = (id: string | null, dates: string[], status: Plan['status'] = 'draft'): Plan => ({ id, status, settings: { ...defaultSettings, days: dates.length }, slots: dates.map(dinner) })

const today = '2026-12-07'
const past = plan('past', ['2026-11-30', '2026-12-01'])
const now = plan('now', ['2026-12-06', '2026-12-07', '2026-12-08'], 'locked')
const next = plan('next', ['2026-12-10', '2026-12-11'])
const later = plan('later', ['2026-12-20'])

describe('current plan', () => {
  it('picks the plan holding today', () => {
    expect(currentPlan([later, next, now], today)?.id).toBe('now')
  })
  it('counts a free evening inside a plan as held by it', () => {
    expect(currentPlan([plan('gap', ['2026-12-05', '2026-12-09']), next], today)?.id).toBe('gap')
  })
  it('falls back to the next upcoming plan', () => {
    expect(currentPlan([later, next], today)?.id).toBe('next')
  })
  it('falls back to the most recent past plan', () => {
    expect(currentPlan([plan('older', ['2026-11-01']), past], today)?.id).toBe('past')
  })
  it('is empty without plans', () => {
    expect(currentPlan([plan('none', [])], today)).toBeNull()
  })
})

describe('plan view', () => {
  it('waits for plans', () => {
    expect(planView([], undefined, false, today, false)).toEqual({ kind: 'loading' })
  })
  it('shows the empty state without open plans', () => {
    expect(planView([], undefined, true, today, true)).toEqual({ kind: 'empty' })
  })
  it('opens the only plan without a way back when there are no past plans', () => {
    expect(planView([next], undefined, true, today, false)).toEqual({ kind: 'plan', plan: next, back: false, redirect: false })
    expect(planView([next], 'planer', true, today, false)).toEqual({ kind: 'plan', plan: next, back: false, redirect: false })
  })
  it('waits to learn about past plans before deciding on a single plan', () => {
    expect(planView([next], undefined, true, today, null)).toEqual({ kind: 'loading' })
    expect(planView([now, next], undefined, true, today, null).kind).toBe('plan')
  })
  it('opens the current plan with a way back when there is more to choose from', () => {
    expect(planView([now, next], undefined, true, today, false)).toEqual({ kind: 'plan', plan: now, back: true, redirect: true })
    expect(planView([next], undefined, true, today, true)).toEqual({ kind: 'plan', plan: next, back: true, redirect: true })
  })
  it('does not redirect to a plan that is still being saved', () => {
    const fresh = plan(null, ['2026-12-10'])
    expect(planView([fresh], undefined, true, today, true)).toMatchObject({ kind: 'plan', redirect: false })
  })
  it('shows the overview and asked plans', () => {
    expect(planView([now, next], 'planer', true, today, false)).toEqual({ kind: 'overview' })
    expect(planView([now, next], 'next', true, today, false)).toEqual({ kind: 'plan', plan: next, back: true, redirect: false })
  })
  it('says a plan is gone instead of opening another one', () => {
    expect(planView([now, next], 'deleted', true, today, false, null)).toEqual({ kind: 'missing' })
    expect(planView([next], 'deleted', true, today, true, null)).toEqual({ kind: 'missing' })
    expect(planView([], 'deleted', true, today, false, null)).toEqual({ kind: 'missing' })
  })
  it('waits before calling a plan gone', () => {
    expect(planView([now, next], 'deleted', false, today, false, null)).toEqual({ kind: 'loading' })
    expect(planView([now, next], 'deleted', true, today, false, undefined)).toEqual({ kind: 'loading' })
  })
  it('waits for an asked plan that is not open', () => {
    expect(planView([now, next], 'past', true, today, true)).toEqual({ kind: 'loading' })
  })
  it('opens a past plan like any other, with a way back', () => {
    expect(planView([now, next], 'past', true, today, true, past)).toEqual({ kind: 'plan', plan: past, back: true, redirect: false })
    expect(planView([], 'past', true, today, true, past)).toEqual({ kind: 'plan', plan: past, back: true, redirect: false })
  })
})

describe('overview rows', () => {
  it('lists saved plans with dinners, status and dinners waiting for rating', () => {
    const rows = overviewRows([now, next, plan(null, ['2026-12-24'])], new Set(['2026-12-06']))
    expect(rows.map(({ days, notes, ...r }) => r)).toEqual([
      { id: 'now', first: '2026-12-06', last: '2026-12-08', dinners: 3, ready: true, rate: true, rated: 0, total: 3 },
      { id: 'next', first: '2026-12-10', last: '2026-12-11', dinners: 2, ready: false, rate: false, rated: 0, total: 2 },
    ])
  })
  it('counts rated dinners', () => {
    const rated = { ...past, slots: past.slots.map((s, i) => (i === 0 ? { ...s, main: { ...s.main!, rating: 4 } } : s)) }
    expect(overviewRows([rated], new Set())[0]).toMatchObject({ rated: 1, total: 2 })
  })
})

describe('overview details', () => {
  it('lists each dinner with its day, dish and category, marking today and eaten dinners', () => {
    const [row] = overviewRows([now], new Set(), today)
    expect(row.days.map((d) => [d.date, d.dish, d.cat, d.today, d.past])).toEqual([
      ['2026-12-06', 'r-2026-12-06', 'other', false, true],
      ['2026-12-07', 'r-2026-12-07', 'other', true, false],
      ['2026-12-08', 'r-2026-12-08', 'other', false, false],
    ])
  })
  it('shows a dinner without a dish as empty', () => {
    const empty = { ...next, slots: next.slots.map((s, i) => (i === 0 ? { ...s, main: null } : s)) }
    expect(overviewRows([empty], new Set(), today)[0].days[0]).toMatchObject({ dish: null, cat: 'other' })
  })
  it('says a draft is not ready yet', () => {
    expect(overviewRows([next], new Set(), today)[0].notes).toEqual(['Ikke klar endnu'])
  })
  it('counts rated dinners on past plans', () => {
    const rated = { ...past, slots: past.slots.map((s, i) => (i === 0 ? { ...s, main: { ...s.main!, rating: 4 } } : s)) }
    expect(overviewRows([rated], new Set(), today)[0].notes).toEqual(['1 af 2 bedømt'])
    const all = { ...past, slots: past.slots.map((s) => ({ ...s, main: { ...s.main!, rating: 3 } })) }
    expect(overviewRows([all], new Set(), today)[0].notes).toEqual(['Alle bedømt'])
  })
  it('tells what is left to buy for a ready plan', () => {
    expect(overviewRows([now], new Set(), today, [line('a', 'now'), line('b', 'now', { checked_at: 'x' })])[0].notes).toEqual(['1 vare mangler'])
  })
})

const line = (key: string, planId: string | null, over: Partial<ListItem> = {}): ListItem => ({
  id: `${key}-${planId}`, list_id: 'home', name: key, qty: null, unit: null, amount_text: null, note: null, key, category: 'other', position: 0,
  checked_at: null, checked_by: null, added_by: null, created_at: '2026-12-01', plan_id: planId, plan_date: null, recipe_id: null,
  cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null, ...over,
})

describe('shopping notes', () => {
  it('counts unbought lines from the plan, once per item', () => {
    expect(shoppingNotes('P', [line('mel', 'P'), line('mel', 'Q'), line('æg', 'P'), line('ost', 'P', { checked_at: 'x' }), line('kaffe', null)])).toEqual(['2 varer mangler'])
  })
  it('counts new lines waiting to be checked against the pantry', () => {
    expect(shoppingNotes('P', [line('mel', 'P', { pending: true }), line('æg', 'P', { checked_at: 'x' })])).toEqual(['1 ny vare'])
    expect(shoppingNotes('P', [line('mel', 'P', { pending: true }), line('æg', 'P')])).toEqual(['1 vare mangler', '1 ny vare'])
  })
  it('says all is bought when lines are checked or at home', () => {
    expect(shoppingNotes('P', [line('mel', 'P', { checked_at: 'x' }), line('æg', 'P', { have_at: 'x' })])).toEqual(['Alt købt'])
  })
  it('says nothing without lines from the plan', () => {
    expect(shoppingNotes('P', [line('mel', 'Q'), line('æg', 'P', { cleared_at: 'x' })])).toEqual([])
  })
})
