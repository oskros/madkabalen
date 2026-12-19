import { describe, expect, it } from 'vitest'
import { planRows } from './plans'
import { dayWhen, pastDays, startTime, tonightState } from './tonight'
import { dinner, dish, plan } from './testFixtures'

const at = (iso: string) => new Date(iso)
const timed = (id: string, active: number, passive: number | null = null) => dish(id, { active_minutes: active, passive_minutes: passive })

describe('start time', () => {
  it('counts the main dish back from dinner time', () => {
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 25, 20) }), '18:00:00')).toBe('17.15')
  })
  it('lets a longer side set the time, as they cook alongside', () => {
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 30), side: timed('b', 10, 40) }), '18:00')).toBe('17.10')
  })
  it('rounds down to five minutes, like the cook reminder', () => {
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 33) }), '18:30')).toBe('17.55')
  })
  it('leaves out a dish made ahead, as only a side is cooked at dinner time', () => {
    const made = { a: { pre: 0, post: 180 } }
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 55, 20) }), '18:00', made)).toBeNull()
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 55, 20), side: timed('b', 5, 20) }), '18:00', made)).toBe('17.35')
    expect(startTime(dinner('2026-12-09', null, { main: timed('b', 30), side: timed('a', 55, 20) }), '18:00', made)).toBe('17.30')
  })
  it('says nothing without a time on the main dish', () => {
    expect(startTime(dinner('2026-12-09', null, { main: timed('a', 0, 30) }), '18:00')).toBeNull()
    expect(startTime(dinner('2026-12-09', null), '18:00')).toBeNull()
  })
})

describe('I aften and I morgen', () => {
  it('names tonight and tomorrow', () => {
    const now = at('2026-12-09T15:30:00+01:00')
    expect(dayWhen('2026-12-09', now)).toBe('I aften')
    expect(dayWhen('2026-12-10', now)).toBe('I morgen')
    expect(dayWhen('2026-12-08', now)).toBeNull()
    expect(dayWhen('2026-12-11', now)).toBeNull()
  })
  it('keeps tonight until midnight in Copenhagen, after dinner too', () => {
    expect(dayWhen('2026-12-09', at('2026-12-09T23:59:00+01:00'))).toBe('I aften')
    expect(dayWhen('2026-12-10', at('2026-12-09T23:59:00+01:00'))).toBe('I morgen')
    expect(dayWhen('2026-12-09', at('2026-12-10T00:00:00+01:00'))).toBeNull()
    expect(dayWhen('2026-12-10', at('2026-12-10T00:00:00+01:00'))).toBe('I aften')
  })
  it('shows the start time until dinner time, then asks for a rating once the evening is over', () => {
    const tonight = dinner('2026-12-09', null, { main: timed('a', 25, 20) })
    expect(tonightState(tonight, at('2026-12-09T15:30:00+01:00'), '18:00')).toEqual({ start: '17.15', rate: false })
    expect(tonightState(tonight, at('2026-12-09T18:00:00+01:00'), '18:00')).toEqual({ start: null, rate: false })
    expect(tonightState(tonight, at('2026-12-09T21:00:00+01:00'), '18:00')).toEqual({ start: null, rate: true })
  })
  it('does not ask again for a rated dinner', () => {
    const rated = dinner('2026-12-09', null, { main: dish('a', { active_minutes: 20, rating: 4 }) })
    expect(tonightState(rated, at('2026-12-09T21:00:00+01:00'), '18:00').rate).toBe(false)
  })
})

describe('past days', () => {
  const week = plan('p', ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => dinner(d)))
  it('folds the dinners before today into one row with how many wait for a rating', () => {
    const past = pastDays(planRows(week), '2026-12-09')!
    expect(past.rows.map((r) => r.date)).toEqual(['2026-12-07', '2026-12-08'])
    expect(past.label).toBe('Man–tir')
    expect(past.toRate).toBe(2)
  })
  it('never folds tonight, also after dinner', () => {
    expect(pastDays(planRows(week), '2026-12-09')!.rows.some((r) => r.date === '2026-12-09')).toBe(false)
  })
  it('counts only unrated dinners and skips free evenings', () => {
    const mixed = plan('p', [dinner('2026-12-05', null, { main: dish('a', { rating: 3 }) }), dinner('2026-12-07'), dinner('2026-12-10')])
    const past = pastDays(planRows(mixed), '2026-12-09')!
    expect(past.rows.map((r) => r.date)).toEqual(['2026-12-05', '2026-12-07'])
    expect(past).toMatchObject({ label: 'Lør–man', toRate: 1 })
  })
  it('names a single day alone and dates a span of a week or more', () => {
    expect(pastDays(planRows(week), '2026-12-08')!.label).toBe('Man')
    const long = plan('p', [dinner('2026-11-30'), dinner('2026-12-08'), dinner('2026-12-10')])
    expect(pastDays(planRows(long), '2026-12-09')!.label).toBe('Man 30.–tir 8.')
  })
  it('is empty when the plan starts today or later', () => {
    expect(pastDays(planRows(week), '2026-12-07')).toBeNull()
  })
})
