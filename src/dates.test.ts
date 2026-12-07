import { describe, expect, it } from 'vitest'
import { addDays, dateFor, mondayOf, planDates, weekDay, withDates } from './dates'
import type { Slot } from './types'

const slot = (day: number, date?: string, locked = false): Slot => ({ day, date, main: null, side: null, locked })

describe('week and day to date', () => {
  it('starts an ISO week on its Monday, also across new year', () => {
    expect(mondayOf('2026-W50')).toBe('2026-12-07')
    expect(mondayOf('2026-W01')).toBe('2025-12-29')
    expect(mondayOf('2026-W53')).toBe('2026-12-28')
    expect(mondayOf('2020-W53')).toBe('2020-12-28')
  })
  it('puts dag n on the Monday plus n - 1', () => {
    expect(dateFor('2026-W50', 1)).toBe('2026-12-07')
    expect(dateFor('2026-W50', 7)).toBe('2026-12-13')
    expect(dateFor('2026-W53', 5)).toBe('2027-01-01')
  })
  it('gives back the week and weekday of a date', () => {
    expect(weekDay('2026-12-07')).toEqual({ week: '2026-W50', day: 1 })
    expect(weekDay('2026-12-06')).toEqual({ week: '2026-W49', day: 7 })
    expect(weekDay('2027-01-01')).toEqual({ week: '2026-W53', day: 5 })
    expect(weekDay('2025-12-29')).toEqual({ week: '2026-W01', day: 1 })
    for (const week of ['2026-W01', '2026-W50', '2026-W53', '2027-W10'])
      for (let d = 1; d <= 7; d++) expect(weekDay(dateFor(week, d))).toEqual({ week, day: d })
  })
  it('adds days across months and leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-29', -1)).toBe('2026-03-28')
  })
})

describe('plan dates', () => {
  it('dates a new plan from the Monday of its week', () => {
    expect(planDates('2026-W51', [], 5)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
  })
  it('keeps the dates a plan has and adds days after its last dinner', () => {
    expect(planDates('2026-W51', ['2026-12-14', '2026-12-15'], 4)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'])
  })
  it('drops the last dates when a plan gets fewer dinners', () => {
    expect(planDates('2026-W51', ['2026-12-14', '2026-12-15', '2026-12-16'], 2)).toEqual(['2026-12-14', '2026-12-15'])
  })
  it('keeps a free day inside the plan free', () => {
    const gap = ['2026-12-14', '2026-12-15', '2026-12-17']
    expect(planDates('2026-W51', gap, 3)).toEqual(gap)
    expect(planDates('2026-W51', gap, 4)).toEqual([...gap, '2026-12-18'])
  })
  it('keeps the hand-mapped 2026-W50 plan that starts on Sunday and skips Thursday', () => {
    const w50 = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-11', '2026-12-12']
    expect(planDates('2026-W50', w50, 6)).toEqual(w50)
    expect(planDates('2026-W50', w50, 7)).toEqual([...w50, '2026-12-13'])
    expect(planDates('2026-W50', w50, 5)).toEqual(w50.slice(0, 5))
  })
})

describe('withDates', () => {
  it('gives dag n the n-th date of the plan', () => {
    const slots = withDates('2026-W50', [slot(1, '2026-12-06'), slot(2, '2026-12-07'), slot(3)])
    expect(slots.map((s) => [s.day, s.date])).toEqual([[1, '2026-12-06'], [2, '2026-12-07'], [3, '2026-12-08']])
  })
  it('keeps a kept dinner on its date when an earlier day is dropped', () => {
    const before = [slot(1, '2026-12-14'), slot(2, '2026-12-15'), slot(4, '2026-12-17', true)]
    const renumbered = before.map((s, i) => ({ ...s, day: i + 1 }))
    expect(withDates('2026-W51', renumbered).map((s) => [s.day, s.date, s.locked])).toEqual([
      [1, '2026-12-14', false],
      [2, '2026-12-15', false],
      [3, '2026-12-17', true],
    ])
  })
})
