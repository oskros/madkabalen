import { fromDayNo } from './dates'
import { describe, expect, it } from 'vitest'
import { fillPlan, neighbours, setDates, settingsRepairs } from './planner'
import { defaultPlanSettings, type Recipe, type PlanSettings, type Slot } from './types'

const r = (id: string, extra: Partial<Recipe> = {}) =>
  ({ id, name: id, active_minutes: 30, is_vegetarian: false, is_vegan: false, is_pescetarian: false, proteins: [], heroes: [], ingredient_names: [], ...extra }) as Recipe
const week = (locked: boolean[]): Slot[] => locked.map((l, i) => ({ day: i + 1, date: fromDayNo(i + 1), main: r(`m${i + 1}`), side: null, locked: l }))
const mains = (slots: Slot[]) => slots.map((s) => `${s.day}:${s.main?.id ?? '-'}${s.locked ? '*' : ''}`)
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
  const at = (day: number, protein: string): Slot => ({ day, date: fromDayNo(day), main: r(`m${day}`, { proteins: [protein] }), side: null, locked: false })
  it('counts the dinners just before and after, across a skipped day', () => {
    const slots = [at(1, 'a'), at(3, 'b'), at(4, 'c'), at(9, 'd')]
    expect(neighbours(slots, 3).map((s) => s.day)).toEqual([1, 4])
    expect(neighbours(slots, 2).map((s) => s.day)).toEqual([1, 3])
  })
  it('does not count a dinner three or more days away', () => {
    expect(neighbours([at(1, 'a'), at(4, 'b')], 4)).toEqual([])
  })
})

describe('settingsRepairs', () => {
  const base: PlanSettings = { ...defaultPlanSettings, days: 4, maxMinutes: null, vegDays: 1, veganDays: 0, pescDays: 0, avoid: [], include: [] }
  const plan = (): Slot[] => [
    { day: 1, date: fromDayNo(1), main: r('veg', { is_vegetarian: true }), side: null, locked: false },
    { day: 2, date: fromDayNo(2), main: r('slow', { active_minutes: 60 }), side: r('s2'), locked: false },
    { day: 3, date: fromDayNo(3), main: r('pinned-slow', { active_minutes: 70 }), side: null, locked: true },
    { day: 4, date: fromDayNo(4), main: r('meat'), side: r('s4'), locked: false },
  ]
  const none = new Set<string>()

  it('touches nothing when only a day is added or a diet day removed', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, days: 5 }, none).mains)).toEqual([])
    expect(days(settingsRepairs(plan(), base, { ...base, vegDays: 0 }, none).mains)).toEqual([])
  })
  it('swaps only open dishes over a tighter time limit', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, maxMinutes: 45 }, none).mains)).toEqual([2])
  })
  it('counts waiting time towards the time limit', () => {
    const oven = plan().map((s) => (s.day === 4 ? { ...s, main: r('oven', { active_minutes: 15, passive_minutes: 40 }) } : s))
    expect(days(settingsRepairs(oven, base, { ...base, maxMinutes: 45 }, none).mains)).toEqual([2, 4])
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
    const before: Slot = { day: 1, date: fromDayNo(1), main: chicken, side: null, locked: true }
    const pools = { mains: [chicken, r('kylling-2', { proteins: ['kylling'] }), r('laks', { proteins: ['laks'] })], veg: [], sides: [] }
    const [first] = fillPlan([{ day: 2, date: fromDayNo(2), main: null, side: null, locked: false }], pools, { ...defaultPlanSettings, days: 1 }, new Set(), [before])
    expect(first.main?.id).toBe('laks')
  })
})
