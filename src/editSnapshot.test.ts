import { describe, expect, it } from 'vitest'
import { dropSnapshot, editKey, planChanged, readSnapshot, writeSnapshot } from './editSnapshot'
import { forgetLists } from './listSync'
import type { Plan } from './api'
import type { Recipe } from './types'

const r = (id: string) => ({ id, name: id }) as Recipe
const plan = (over: Partial<Plan> = {}): Plan => ({
  id: 'p1',
  status: 'locked',
  settings: { days: 2, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] },
  dinners: [
    { day: 1, date: '2026-12-13', main: r('a'), side: null, kept: true },
    { day: 2, date: '2026-12-14', main: r('b'), side: r('s'), kept: true },
  ],
  freezer: [],
  ...over,
})

function memory() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size },
  }
}

describe('edit snapshot', () => {
  it('round-trips and is forgotten on sign-out', () => {
    const s = memory()
    writeSnapshot(plan(), s)
    expect(readSnapshot('p1', s)?.dinners[1].side?.id).toBe('s')
    forgetLists(s)
    expect(s.getItem(editKey('p1'))).toBeNull()
    writeSnapshot(plan(), s)
    dropSnapshot('p1', s)
    expect(readSnapshot('p1', s)).toBeNull()
  })

  it('sees dishes, sides, days, settings and the freezer, but not status, order of keys or kept', () => {
    const saved = plan()
    expect(planChanged({ ...saved, status: 'draft', dinners: saved.dinners.map((d) => ({ ...d, kept: false })).reverse(), settings: { include: [], avoid: [], pescDays: 0, veganDays: 0, vegDays: 0, limits: {}, days: 5 } }, saved)).toBe(false)
    expect(planChanged({ ...saved, dinners: [saved.dinners[0], { ...saved.dinners[1], side: null }] }, saved)).toBe(true)
    expect(planChanged({ ...saved, dinners: [saved.dinners[0], { ...saved.dinners[1], main: r('c') }] }, saved)).toBe(true)
    expect(planChanged({ ...saved, dinners: [saved.dinners[0]] }, saved)).toBe(true)
    expect(planChanged({ ...saved, settings: { ...saved.settings, vegDays: 1 } }, saved)).toBe(true)
    expect(planChanged({ ...saved, freezer: ['hakket oksekød'] }, saved)).toBe(true)
  })
})
