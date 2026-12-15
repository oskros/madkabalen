import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { currentPlan, overviewRows, planView, shoppingNotes } from './planView'
import type { ListItem } from './shoppingLists'
import { dinner, dish, plan as planOf } from './testFixtures'

const plan = (id: string | null, dates: string[], status: Plan['status'] = 'draft') => planOf(id, dates.map((d) => dinner(d)), status)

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
    expect(planView([], undefined, false, today)).toEqual({ kind: 'loading' })
  })
  it('shows the empty state without open plans', () => {
    expect(planView([], undefined, true, today)).toEqual({ kind: 'empty' })
  })
  it('opens the only plan with a way back to the overview', () => {
    expect(planView([next], undefined, true, today)).toEqual({ kind: 'plan', plan: next, back: true, redirect: true })
  })
  it('shows the overview with a single plan', () => {
    expect(planView([next], 'planer', true, today)).toEqual({ kind: 'overview' })
  })
  it('opens the current plan with a way back when there is more to choose from', () => {
    expect(planView([now, next], undefined, true, today)).toEqual({ kind: 'plan', plan: now, back: true, redirect: true })
  })
  it('does not redirect to a plan that is still being saved', () => {
    const fresh = plan(null, ['2026-12-10'])
    expect(planView([fresh], undefined, true, today)).toMatchObject({ kind: 'plan', redirect: false })
  })
  it('shows the overview and asked plans', () => {
    expect(planView([now, next], 'planer', true, today)).toEqual({ kind: 'overview' })
    expect(planView([now, next], 'next', true, today)).toEqual({ kind: 'plan', plan: next, back: true, redirect: false })
  })
  it('says a plan is gone instead of opening another one', () => {
    expect(planView([now, next], 'deleted', true, today, null)).toEqual({ kind: 'missing' })
    expect(planView([next], 'deleted', true, today, null)).toEqual({ kind: 'missing' })
    expect(planView([], 'deleted', true, today, null)).toEqual({ kind: 'missing' })
  })
  it('waits before calling a plan gone', () => {
    expect(planView([now, next], 'deleted', false, today, null)).toEqual({ kind: 'loading' })
    expect(planView([now, next], 'deleted', true, today, undefined)).toEqual({ kind: 'loading' })
  })
  it('waits for an asked plan that is not open', () => {
    expect(planView([now, next], 'past', true, today)).toEqual({ kind: 'loading' })
  })
  it('opens a past plan like any other, with a way back', () => {
    expect(planView([now, next], 'past', true, today, past)).toEqual({ kind: 'plan', plan: past, back: true, redirect: false })
    expect(planView([], 'past', true, today, past)).toEqual({ kind: 'plan', plan: past, back: true, redirect: false })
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
    const rated = { ...past, dinners: past.dinners.map((s, i) => (i === 0 ? { ...s, main: { ...s.main!, rating: 4 } } : s)) }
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
    const empty = { ...next, dinners: next.dinners.map((s, i) => (i === 0 ? { ...s, main: null } : s)) }
    expect(overviewRows([empty], new Set(), today)[0].days[0]).toMatchObject({ dish: null, cat: 'other' })
  })
  it('names the side and gives each rated dish its own stars', () => {
    const eaten = planOf('eaten', [
      dinner('2026-11-30', 'Lasagne', { main: dish('Lasagne', { rating: 4 }), side: dish('Grøn salat', { rating: 3 }) }),
      dinner('2026-12-01', 'Suppe', { main: dish('Suppe', { rating: 5 }), side: dish('Brød') }),
      dinner('2026-12-02', 'Tacos', { main: dish('Tacos', { rating: 2 }) }),
      dinner('2026-12-03', 'Gryde'),
    ])
    expect(overviewRows([eaten], new Set(), today)[0].days.map((d) => [d.dish, d.dishRating, d.side, d.sideRating])).toEqual([
      ['Lasagne', 4, 'Grøn salat', 3],
      ['Suppe', 5, 'Brød', null],
      ['Tacos', 2, null, null],
      ['Gryde', null, null, null],
    ])
  })
  it('leaves the draft status to the Forslag chip', () => {
    expect(overviewRows([next], new Set(), today)[0].notes).toEqual([])
  })
  it('counts rated dinners on past plans', () => {
    const rated = { ...past, dinners: past.dinners.map((s, i) => (i === 0 ? { ...s, main: { ...s.main!, rating: 4 } } : s)) }
    expect(overviewRows([rated], new Set(), today)[0].notes).toEqual(['1 af 2 bedømt'])
    const all = { ...past, dinners: past.dinners.map((s) => ({ ...s, main: { ...s.main!, rating: 3 } })) }
    expect(overviewRows([all], new Set(), today)[0].notes).toEqual(['Alle bedømt'])
  })
  it('tells what is left to buy for a ready plan', () => {
    expect(overviewRows([now], new Set(), today, [line('a', 'now'), line('b', 'now', { checked_at: 'x' })])[0].notes).toEqual(['1 vare mangler'])
  })
})

const line = (key: string, planId: string | null, over: Partial<ListItem> = {}): ListItem => ({
  id: `${key}-${planId}`, list_id: 'home', name: key, qty: null, unit: null, amount_text: null, note: null, key, category: 'other', position: 0,
  checked_at: null, checked_by: null, added_by: null, created_at: '2026-12-01', plan_id: planId, plan_date: null, recipe_id: null,
  cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, ...over,
})

describe('shopping notes', () => {
  it('counts unbought lines from the plan, once per item', () => {
    expect(shoppingNotes('P', [line('mel', 'P'), line('mel', 'Q'), line('æg', 'P'), line('ost', 'P', { checked_at: 'x' }), line('kaffe', null)])).toEqual(['2 varer mangler'])
  })
  it('counts new lines waiting to be checked against the pantry', () => {
    expect(shoppingNotes('P', [line('mel', 'P', { pending: true }), line('æg', 'P', { checked_at: 'x' })])).toEqual(['1 ny vare'])
    expect(shoppingNotes('P', [line('mel', 'P', { pending: true }), line('salt', 'P', { pending: true, have_at: 'x' })]), 'a pre-ticked staple is not new to buy').toEqual(['1 ny vare'])
    expect(shoppingNotes('P', [line('mel', 'P', { pending: true }), line('æg', 'P')])).toEqual(['1 vare mangler', '1 ny vare'])
  })
  it('says all is bought when lines are checked or at home', () => {
    expect(shoppingNotes('P', [line('mel', 'P', { checked_at: 'x' }), line('æg', 'P', { have_at: 'x' })])).toEqual(['Alt købt'])
  })
  it('says nothing without lines from the plan', () => {
    expect(shoppingNotes('P', [line('mel', 'Q'), line('æg', 'P', { cleared_at: 'x' })])).toEqual([])
  })
})
