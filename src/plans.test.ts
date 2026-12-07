import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { dayNo } from './dates'
import { planDiets } from './planner'
import { canReplace, chunkRows, contextFor, dateStrip, defaultStart, isOpenPlan, isSkipped, planRows, ratedCount, stripRange } from './plans'
import { defaultSettings, type Recipe, type Slot } from './types'

const dish = (id: string, extra: Partial<Recipe> = {}) => ({ id, name: id, rating: null, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [], ...extra }) as Recipe
const dinner = (date: string, main = `r-${date}`, extra: Partial<Recipe> = {}): Slot => ({ day: dayNo(date), date, main: dish(main, extra), side: null, locked: false })
const plan = (id: string, dates: string[], status: Plan['status'] = 'draft'): Plan => ({ id, status, settings: { ...defaultSettings, days: dates.length }, slots: dates.map((d) => dinner(d)) })

// Monday 7 December 2026: a plan from Wednesday 9th to Sunday 20th with Thursday 10th and Tuesday 15th off.
const longPlan = () => plan('long', ['2026-12-09', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])

describe('plan rows', () => {
  it('shows every date from the first to the last dinner, with "Ingen middag" gaps', () => {
    const rows = planRows(longPlan())
    expect(rows).toHaveLength(12)
    expect(rows.filter((r) => r.slot)).toHaveLength(10)
    expect(rows.filter((r) => !r.slot).map((r) => r.date)).toEqual(['2026-12-10', '2026-12-15'])
  })
  it('wraps a long plan after seven dinners, keeping free dates inside their row', () => {
    const chunks = chunkRows(planRows(longPlan()), 7)
    expect(chunks.map((c) => c.filter((r) => r.slot).length)).toEqual([7, 3])
    expect(chunks[0].length).toBe(9)
  })
  it('counts a plan as open while any dinner is today or later', () => {
    expect(isOpenPlan(plan('a', ['2026-12-05', '2026-12-07']), '2026-12-07')).toBe(true)
    expect(isOpenPlan(plan('a', ['2026-12-05', '2026-12-06']), '2026-12-07')).toBe(false)
  })
})

describe('new plan defaults', () => {
  it('starts on the first free day from today, past the days a plan skipped', () => {
    expect(defaultStart([longPlan(), plan('old', ['2026-12-01'])], '2026-12-07')).toBe('2026-12-07')
    expect(defaultStart([longPlan()], '2026-12-09')).toBe('2026-12-21')
  })
  it('starts today when nothing is planned ahead', () => {
    expect(defaultStart([], '2026-12-07')).toBe('2026-12-07')
    expect(defaultStart([plan('old', ['2026-12-01', '2026-12-06'])], '2026-12-07')).toBe('2026-12-07')
  })
  it('takes a free day between two plans', () => {
    const a = plan('a', ['2026-12-07', '2026-12-08'])
    const b = plan('b', ['2026-12-10', '2026-12-11'], 'locked')
    expect(defaultStart([a, b], '2026-12-07')).toBe('2026-12-09')
  })
  it('skips days inside overlapping plans, even where one plan has a gap the other fills', () => {
    const a = plan('a', ['2026-12-07', '2026-12-10'])
    const b = plan('b', ['2026-12-08', '2026-12-12'])
    expect(defaultStart([a, b], '2026-12-07')).toBe('2026-12-13')
  })
  it('shows two weeks past the start, and up to four weeks after the last dinner', () => {
    expect(stripRange([], '2026-12-07', 0)).toEqual({ start: '2026-12-07', shown: 14, max: 28 })
    expect(stripRange([longPlan()], '2026-12-07', 0)).toEqual({ start: '2026-12-07', shown: 14, max: 14 + 28 })
    expect(stripRange([longPlan()], '2026-12-07', 100).shown).toBe(14 + 28)
    expect(stripRange([longPlan()], '2026-12-09', 0)).toEqual({ start: '2026-12-21', shown: 12 + 14, max: 12 + 28 })
  })
})

describe('skipped days', () => {
  it('blocks a day without dinner strictly inside a plan, not the days around it', () => {
    const plans = [longPlan()]
    expect(isSkipped(plans, '2026-12-10')).toBe(true)
    expect(isSkipped(plans, '2026-12-15')).toBe(true)
    expect(isSkipped(plans, '2026-12-08')).toBe(false)
    expect(isSkipped(plans, '2026-12-21')).toBe(false)
    expect(isSkipped(plans, '2026-12-09')).toBe(false)
    expect(isSkipped(plans, '2026-12-20')).toBe(false)
  })
  it('does not count a day another plan fills as skipped', () => {
    expect(isSkipped([longPlan(), plan('o', ['2026-12-10'])], '2026-12-10')).toBe(false)
  })
  it('makes skipped days unpickable in the strip', () => {
    const strip = dateStrip([longPlan()], '2026-12-07', 16, '2026-12-07')
    const at = (d: string) => strip.find((c) => c.date === d)!
    expect(at('2026-12-10')).toMatchObject({ taken: null, skipped: true })
    expect(canReplace(at('2026-12-10'))).toBe(false)
    expect(canReplace(at('2026-12-08'))).toBe(true)
    expect(canReplace(at('2026-12-22'))).toBe(true)
    const ready = dateStrip([plan('r', ['2026-12-07', '2026-12-09'], 'locked')], '2026-12-07', 3, '2026-12-07')
    expect(ready.map(canReplace)).toEqual([false, false, false])
  })
  it('ignores a past plan', () => {
    const old = plan('old', ['2026-12-01', '2026-12-06'])
    expect(dateStrip([old], '2026-12-07', 2, '2026-12-07').map((c) => c.skipped)).toEqual([false, false])
  })
})

describe('taken dates', () => {
  const draft = plan('d', ['2026-12-08', '2026-12-09'])
  const ready = plan('r', ['2026-12-11'], 'locked')
  const strip = dateStrip([draft, ready], '2026-12-07', 6, '2026-12-07')
  it('shows the dish on a date that already has a dinner', () => {
    expect(strip.map((c) => c.taken?.dish ?? null)).toEqual([null, 'r-2026-12-08', 'r-2026-12-09', null, 'r-2026-12-11', null])
  })
  it('lets a draft dinner be replaced but not one in a ready plan', () => {
    expect(canReplace(strip[1])).toBe(true)
    expect(canReplace(strip[4])).toBe(false)
    expect(canReplace(strip[0])).toBe(true)
  })
})

describe('planner context', () => {
  it('gives the other plans\' dinners a week either side, kept, minus replaced dates', () => {
    const other = plan('o', ['2026-12-01', '2026-12-02', '2026-12-10', '2026-12-30'])
    const ctx = contextFor([other], ['2026-12-09', '2026-12-11'], 'me', ['2026-12-10'])
    expect(ctx.map((s) => s.date)).toEqual(['2026-12-02'])
    expect(ctx.every((s) => s.locked)).toBe(true)
  })
})

describe('diet days on dates', () => {
  it('counts diet days per dinner, so a skipped date never holds one', () => {
    const slots = longPlan().slots.map((s) => ({ ...s, main: null }))
    const diets = planDiets(slots, { ...defaultSettings, days: slots.length, vegDays: 3 })
    expect(diets.size).toBe(3)
    for (const day of diets.keys()) expect(slots.some((s) => s.day === day)).toBe(true)
  })
})

describe('past plan line', () => {
  it('counts a dinner as rated when its main dish and side are rated', () => {
    const p = plan('p', ['2026-11-21', '2026-11-22', '2026-11-23'])
    p.slots[0].main!.rating = 4
    expect(ratedCount(p)).toEqual({ rated: 1, total: 3 })
    p.slots[1].main!.rating = 5
    p.slots[1].side = { ...p.slots[1].main!, id: 'side', rating: null }
    expect(ratedCount(p)).toEqual({ rated: 1, total: 3 })
    p.slots[1].side.rating = 3
    expect(ratedCount(p)).toEqual({ rated: 2, total: 3 })
  })
})
