import { describe, expect, it } from 'vitest'
import { resize, settingsRepairs } from './planner'
import { defaultSettings, type Recipe, type Settings, type Slot } from './types'

const r = (id: string, extra: Partial<Recipe> = {}) =>
  ({ id, name: id, active_minutes: 30, is_vegetarian: false, is_vegan: false, is_pescetarian: false, proteins: [], heroes: [], ingredient_names: [], ...extra }) as Recipe
const week = (locked: boolean[]): Slot[] => locked.map((l, i) => ({ day: i + 1, main: r(`m${i + 1}`), side: null, locked: l }))
const mains = (slots: Slot[]) => slots.map((s) => `${s.day}:${s.main?.id ?? '-'}${s.locked ? '*' : ''}`)
const days = (set: Set<number>) => [...set].sort()

describe('resize', () => {
  it('adds empty days at the end and keeps every dish', () => {
    expect(mains(resize(week([false, true, false]), 5))).toEqual(['1:m1', '2:m2*', '3:m3', '4:-', '5:-'])
  })
  it('drops unpinned days from the end first and renumbers', () => {
    expect(mains(resize(week([false, false, true, false, true]), 3))).toEqual(['1:m1', '2:m3*', '3:m5*'])
  })
  it('never drops a pinned dish', () => {
    expect(mains(resize(week([true, false, true]), 2))).toEqual(['1:m1*', '2:m3*'])
  })
})

describe('settingsRepairs', () => {
  const base: Settings = { ...defaultSettings, days: 4, maxMinutes: null, vegDays: 1, veganDays: 0, pescDays: 0, avoid: [], include: [] }
  const plan = (): Slot[] => [
    { day: 1, main: r('veg', { is_vegetarian: true }), side: null, locked: false },
    { day: 2, main: r('slow', { active_minutes: 60 }), side: r('s2'), locked: false },
    { day: 3, main: r('pinned-slow', { active_minutes: 70 }), side: null, locked: true },
    { day: 4, main: r('meat'), side: r('s4'), locked: false },
  ]
  const none = new Set<string>()

  it('touches nothing when only a day is added or a diet day removed', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, days: 5 }, none).mains)).toEqual([])
    expect(days(settingsRepairs(plan(), base, { ...base, vegDays: 0 }, none).mains)).toEqual([])
  })
  it('swaps only open dishes over a tighter time limit', () => {
    expect(days(settingsRepairs(plan(), base, { ...base, maxMinutes: 45 }, none).mains)).toEqual([2])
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
