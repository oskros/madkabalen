import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { dayNo } from './dates'
import { currentPlan, overviewHash, overviewRows, planView } from './planView'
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
  it('leaves a plan that is gone for the overview, or the last plan', () => {
    expect(planView([now, next], 'deleted', true, today, false, null)).toEqual({ kind: 'missing', to: overviewHash })
    expect(planView([next], 'deleted', true, today, true, null)).toEqual({ kind: 'missing', to: '#madplan' })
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
    expect(overviewRows([now, next, plan(null, ['2026-12-24'])], new Set(['2026-12-06']))).toEqual([
      { id: 'now', first: '2026-12-06', last: '2026-12-08', dinners: 3, ready: true, rate: true, rated: 0, total: 3 },
      { id: 'next', first: '2026-12-10', last: '2026-12-11', dinners: 2, ready: false, rate: false, rated: 0, total: 2 },
    ])
  })
  it('counts rated dinners', () => {
    const rated = { ...past, slots: past.slots.map((s, i) => (i === 0 ? { ...s, main: { ...s.main!, rating: 4 } } : s)) }
    expect(overviewRows([rated], new Set())[0]).toMatchObject({ rated: 1, total: 2 })
  })
})
