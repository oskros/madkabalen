import { fromDayNo } from './dates'
import { describe, expect, it } from 'vitest'
import { emptyDinners, fillPlan, limitsFor, neighbours, nextLimit, reshuffleDay, setDates, settingsRepairs, withLimit } from './planner'
import { DEFAULT_PLAN_SETTINGS, type Recipe, type PlanSettings, type Dinner } from './types'

const r = (id: string, extra: Partial<Recipe> = {}) =>
  ({ id, name: id, active_minutes: 30, is_vegetarian: false, is_vegan: false, is_pescetarian: false, proteins: [], heroes: [], ingredient_names: [], ...extra }) as Recipe
const week = (kept: boolean[]): Dinner[] => kept.map((l, i) => ({ day: i + 1, date: fromDayNo(i + 1), main: r(`m${i + 1}`), side: null, kept: l }))
const mains = (dinners: Dinner[]) => dinners.map((s) => `${s.day}:${s.main?.id ?? '-'}${s.kept ? '*' : ''}`)
const days = (set: Set<number>) => [...set].sort()

describe('setDates', () => {
  it('keeps dinners on dates still chosen, starts new dates empty, and sorts by date', () => {
    expect(mains(setDates(week([false, true, false]), [5, 2, 1]))).toEqual(['1:m1', '2:m2*', '5:-'])
  })
  it('drops dinners on dates no longer chosen', () => {
    expect(mains(setDates(week([false, false, true]), [3]))).toEqual(['3:m3*'])
  })
})

describe('neighbours', () => {
  const at = (day: number, protein: string): Dinner => ({ day, date: fromDayNo(day), main: r(`m${day}`, { proteins: [protein] }), side: null, kept: false })
  it('counts the dinners just before and after, across a skipped day', () => {
    const dinners = [at(1, 'a'), at(3, 'b'), at(4, 'c'), at(9, 'd')]
    expect(neighbours(dinners, 3).map((s) => s.day)).toEqual([1, 4])
    expect(neighbours(dinners, 2).map((s) => s.day)).toEqual([1, 3])
  })
  it('does not count a dinner three or more days away', () => {
    expect(neighbours([at(1, 'a'), at(4, 'b')], 4)).toEqual([])
  })
})

describe('settingsRepairs', () => {
  const base: PlanSettings = { ...DEFAULT_PLAN_SETTINGS, days: 4, limits: {}, vegDays: 1, veganDays: 0, pescDays: 0, avoid: [], include: [] }
  const plan = (): Dinner[] => [
    { day: 1, date: fromDayNo(1), main: r('veg', { is_vegetarian: true }), side: null, kept: false },
    { day: 2, date: fromDayNo(2), main: r('slow', { active_minutes: 60 }), side: r('s2'), kept: false },
    { day: 3, date: fromDayNo(3), main: r('pinned-slow', { active_minutes: 70 }), side: null, kept: true },
    { day: 4, date: fromDayNo(4), main: r('meat'), side: r('s4'), kept: false },
  ]
  const none = new Set<string>()
  const all = (m: number) => Object.fromEntries(plan().map((s) => [s.date, m]))

  it('touches nothing when only a day is added or a diet day removed', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, days: 5 }, none).mains)).toEqual([])
    expect(days(settingsRepairs(plan(), base, { ...base, vegDays: 0 }, none).mains)).toEqual([])
  })
  it('swaps only open dishes over a tighter time limit', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, limits: all(45) }, none).mains)).toEqual([2])
  })
  it('swaps only the day whose own limit got tighter', () => {
    const one = { ...base, limits: { [fromDayNo(2)]: 45, [fromDayNo(4)]: 60 } }
    expect(days(settingsRepairs(plan(), base, one, none).mains)).toEqual([2])
    expect(days(settingsRepairs(plan(), one, { ...one, limits: { [fromDayNo(2)]: 60 } }, none).mains)).toEqual([])
  })
  it('counts waiting time towards the time limit', () => {
    const oven = plan().map((s) => (s.day === 4 ? { ...s, main: r('oven', { active_minutes: 15, passive_minutes: 40 }) } : s))
    expect(days(settingsRepairs(oven, base, { ...base, limits: all(45) }, none).mains)).toEqual([2, 4])
  })
  it('swaps one open day for each extra diet day, keeping dishes that already fit', () => {
    const out = settingsRepairs(plan(), base, { ...base, vegDays: 2 }, none)
    expect(out.mains.size).toBe(1)
    expect(out.mains.has(1)).toBe(false)
    expect(out.mains.has(3)).toBe(false)
  })
  it('swaps a dish or just its side when they contain a newly avoided food', () => {
    const out = settingsRepairs(plan(), base, { ...base, avoid: ['svampe'] }, new Set(['meat', 's2', 'pinned-slow']))
    expect(days(out.mains)).toEqual([4])
    expect(days(out.sides)).toEqual([2])
  })
  it('makes room for a new food to include and adds sides when every day should have one', () => {
    expect(settingsRepairs(plan(), base, { ...base, include: ['kapers'] }, none).mains.size).toBe(1)
    expect(days(settingsRepairs(plan(), base, { ...base, sides: 'always' }, none).sides)).toEqual([1])
  })
})

describe('planning next to other plans', () => {
  it('spaces proteins and avoids repeats against the dinners of the plan before', () => {
    const chicken = r('kylling-1', { proteins: ['kylling'] })
    const before: Dinner = { day: 1, date: fromDayNo(1), main: chicken, side: null, kept: true }
    const pools = { mains: [chicken, r('kylling-2', { proteins: ['kylling'] }), r('laks', { proteins: ['laks'] })], veg: [], sides: [] }
    const [first] = fillPlan([{ day: 2, date: fromDayNo(2), main: null, side: null, kept: false }], pools, { ...DEFAULT_PLAN_SETTINGS, days: 1 }, new Set(), [before])
    expect(first.main?.id).toBe('laks')
  })
})

describe('time limit per evening', () => {
  const at = (day: number) => fromDayNo(day)
  const timed = (id: string, minutes: number, extra: Partial<Recipe> = {}) => r(id, { active_minutes: minutes, ...extra })
  const pools = (mains: Recipe[], veg: Recipe[] = []) => ({ mains, veg, sides: [] })
  const plan = (limits: Record<string, number>, extra: Partial<PlanSettings> = {}): PlanSettings => ({ ...DEFAULT_PLAN_SETTINGS, days: 3, limits, ...extra })

  it('cycles 30, 45, 60, no limit and back', () => {
    expect([nextLimit(30), nextLimit(45), nextLimit(60), nextLimit(null)]).toEqual([45, 60, null, 30])
  })

  it('gives each evening a dish within its own limit', () => {
    const p = pools([timed('slow', 90), timed('mid', 40), timed('quick', 25), timed('slow2', 80)])
    const out = fillPlan(emptyDinners(3), p, plan({ [at(1)]: 30, [at(3)]: 45 }))
    expect(out.map((s) => s.main?.id)).toEqual(['quick', 'slow', 'mid'])
  })

  it('counts waiting time, not the day before', () => {
    const p = pools([timed('oven', 15, { passive_minutes: 40 }), timed('marinated', 20, { pre_prep_minutes: 600 })])
    expect(fillPlan(emptyDinners(1), p, plan({ [at(1)]: 30 }, { days: 1 }))[0].main?.id).toBe('marinated')
  })

  it('falls back to the quickest dish that fits the diet when none fits the limit', () => {
    const p = pools([timed('meat', 20)], [timed('veg-slow', 70, { is_vegetarian: true }), timed('veg-less-slow', 50, { is_vegetarian: true })])
    const out = fillPlan(emptyDinners(1), p, plan({ [at(1)]: 30 }, { days: 1, vegDays: 1 }))
    expect(out[0].main?.id).toBe('veg-less-slow')
  })

  it('does not place an include on an evening it is too slow for', () => {
    const carrot = timed('carrot-slow', 60, { ingredient_names: ['gulerod'] })
    const p = pools([carrot, timed('a', 20), timed('b', 25)])
    const out = fillPlan(emptyDinners(2), p, plan({ [at(1)]: 30 }, { days: 2, include: ['gulerod'] }))
    expect(out.map((s) => s.main?.id)).toEqual(['a', 'carrot-slow'])
  })

  it('re-picks one evening within its new limit and leaves the others', () => {
    const p = pools([timed('slow', 70), timed('slow2', 75), timed('quick', 20)])
    const before = fillPlan(emptyDinners(2), p, plan({}, { days: 2 }))
    const after = reshuffleDay(before, 2, p, plan({ [at(2)]: 30 }, { days: 2 }), new Set())
    expect(after[0].main?.id).toBe(before[0].main?.id)
    expect(after[1].main?.id).toBe('quick')
  })

  it('stores a limit only for dates in the plan, and drops it for no limit', () => {
    expect(withLimit({ [at(1)]: 30 }, at(1), null)).toEqual({})
    expect(withLimit({}, at(2), 45)).toEqual({ [at(2)]: 45 })
    expect(limitsFor(emptyDinners(1), { [at(1)]: 30, [at(5)]: 60 })).toEqual({ [at(1)]: 30 })
  })
})
