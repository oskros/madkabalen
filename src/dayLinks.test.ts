import { describe, expect, it } from 'vitest'
import { dayHash, parseDayHash } from '../supabase/functions/_shared/links'
import { dayLanding, dayTarget, planForDate } from './planView'
import { pickWindow, safeHash } from './pushMessage'
import { parseHash } from './route'
import { dinner, dish, plan } from './testFixtures'

describe('day links', () => {
  it('round-trips each landing', () => {
    for (const link of [{ date: '2026-12-09' }, { date: '2026-12-09', recipe: 'laks-i-ovn-2' }, { date: '2026-12-09', rate: true as const }]) {
      expect(parseDayHash(dayHash(link))).toEqual(link)
    }
    expect(dayHash({ date: '2026-12-09', recipe: 'laks' })).toBe('#madplan/dag/2026-12-09/opskrift/laks')
    expect(dayHash({ date: '2026-12-09', rate: true })).toBe('#madplan/dag/2026-12-09/bedoem')
  })
  it('reads the bare date that older reminders carry', () => {
    expect(parseDayHash('#madplan/2026-12-09')).toEqual({ date: '2026-12-09' })
    expect(parseHash('#madplan/2026-12-09')).toEqual({ tab: 'madplan', day: { date: '2026-12-09' } })
  })
  it('routes to the Madplan tab', () => {
    expect(parseHash('#madplan/dag/2026-12-09/opskrift/laks')).toEqual({ tab: 'madplan', day: { date: '2026-12-09', recipe: 'laks' } })
    expect(parseHash('#madplan/abc-123')).toEqual({ tab: 'madplan', plan: 'abc-123' })
  })
  it('rejects anything outside the format', () => {
    for (const h of ['#madplan/dag/2026-12-9', '#madplan/dag/2026-12-09/opskrift/Laks', '#madplan/dag/2026-12-09/opskrift/', '#madplan/dag/2026-12-09/x', '#madplan/2026-12-09/bedoem', '#madplan/dag/2026-12-09/opskrift/a/b']) {
      expect(parseDayHash(h)).toBeNull()
    }
  })
})

describe('safeHash', () => {
  it('lets the app’s pages and day links through', () => {
    for (const h of ['#madplan', '#madplan/abc-123', '#lister/l1', '#madplan/2026-12-09', '#madplan/dag/2026-12-09', '#madplan/dag/2026-12-09/bedoem', '#madplan/dag/2026-12-09/opskrift/laks-i-ovn']) {
      expect(safeHash(h)).toBe(h)
    }
  })
  it('falls back to Madplan for anything else', () => {
    for (const h of ['#madplan/dag/2026-12-09/opskrift/<img>', '#madplan/dag/2026-12-09/opskrift/laks?x=1', '#madplan/dag/2026-12-09/../indstillinger', 'https://evil.example/#madplan', '#indstillinger', 42, null]) {
      expect(safeHash(h)).toBe('#madplan')
    }
  })
})

describe('plan for a date', () => {
  const draft = plan('draft', [dinner('2026-12-08'), dinner('2026-12-09')])
  const locked = plan('locked', [dinner('2026-12-09'), dinner('2026-12-10')], 'locked')
  const newer = plan('newer', [dinner('2026-12-09')])
  it('picks the plan holding the date', () => {
    expect(planForDate([draft], '2026-12-08')?.plan.id).toBe('draft')
    expect(planForDate([draft, locked], '2026-12-10')?.dinner.date).toBe('2026-12-10')
  })
  it('prefers a locked plan, then the one starting last', () => {
    expect(planForDate([draft, newer, locked], '2026-12-09')?.plan.id).toBe('locked')
    expect(planForDate([draft, newer], '2026-12-09')?.plan.id).toBe('newer')
  })
  it('finds nothing for a date no plan holds, or an unsaved plan', () => {
    expect(planForDate([draft, locked], '2026-12-11')).toBeNull()
    expect(planForDate([plan(null, [dinner('2026-12-09')])], '2026-12-09')).toBeNull()
  })
})

describe('landing', () => {
  const d = dinner('2026-12-09', 'laks', { side: dish('kartofler') })
  it('opens the dish the link names', () => {
    expect(dayLanding(d, { date: d.date, recipe: 'laks' })).toEqual({ day: d.day, tab: 'main' })
    expect(dayLanding(d, { date: d.date, recipe: 'kartofler' })).toEqual({ day: d.day, tab: 'side' })
  })
  it('opens the main when the named dish was swapped out', () => {
    expect(dayLanding(d, { date: d.date, recipe: 'torsk' })).toEqual({ day: d.day, tab: 'main' })
  })
  it('opens the rating, or the day', () => {
    expect(dayLanding(d, { date: d.date, rate: true })).toEqual({ rate: d.day })
    expect(dayLanding(d, { date: d.date })).toEqual({ show: d.day })
    expect(dayLanding(dinner(d.date, null), { date: d.date, recipe: 'laks' })).toEqual({ show: d.day })
  })
})

describe('push tap target', () => {
  const p = plan('p1', [dinner('2026-12-08', 'laks'), dinner('2026-12-09', 'torsk')], 'locked')
  it('shows the plan holding the dinner, opens its rating, and swaps the link for the plan page', () => {
    const day = p.dinners[0].day
    expect(dayTarget([p], { date: '2026-12-08', rate: true })).toEqual({ plan: 'p1', request: { rate: day }, hash: '#madplan/p1' })
  })
  it('falls back to Madplan when no plan holds the date', () => {
    expect(dayTarget([p], { date: '2026-12-20', rate: true })).toEqual({ plan: undefined, request: null, hash: '#madplan' })
  })
})

describe('window for a notification tap', () => {
  const w = (url: string, focused = false, visibilityState: DocumentVisibilityState = 'hidden') => ({ url, focused, visibilityState })
  const tab = w('https://oskros.github.io/madkabalen/#lister')
  const app = w('https://oskros.github.io/madkabalen/#madplan', false, 'visible')
  const front = w('https://oskros.github.io/madkabalen/#madplan/p1', true, 'visible')
  it('prefers the window in front, then one on screen, then any', () => {
    expect(pickWindow([tab, app, front], '/madkabalen/')).toBe(front)
    expect(pickWindow([tab, app], '/madkabalen/')).toBe(app)
    expect(pickWindow([tab], '/madkabalen/')).toBe(tab)
  })
  it('ignores windows outside the app', () => {
    expect(pickWindow([w('https://oskros.github.io/other/', true, 'visible')], '/madkabalen/')).toBeUndefined()
  })
})
