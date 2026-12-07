import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { addDates, closeGap, dayBefore, earlierDay, moreDays, reorderDinners, reorderMoves, moveChoices, moveDinner, planForDate, pushDay, removeDinner, type Adjusted } from './adjust'
import { dayNo } from './dates'
import { defaultSettings, type Recipe, type Slot } from './types'

const recipe = (name: string) => ({ id: name, name }) as Recipe
const slot = (date: string, name: string | null, locked = false): Slot => ({ day: dayNo(date), date, main: name ? recipe(name) : null, side: null, locked })
const plan = (id: string, slots: Slot[], status: Plan['status'] = 'draft'): Plan => ({ id, status, settings: defaultSettings, slots })

const today = '2026-12-07'
const ok = (r: Adjusted) => {
  if ('refused' in r) throw new Error(r.refused)
  return r
}
const shape = (slots: Slot[]) => slots.map((s) => `${s.date.slice(8)}:${s.main?.name ?? '-'}`)
const oneDinnerPerDate = (all: Slot[]) => new Set(all.map((s) => s.date)).size === all.length

// Mon 7 to Sun 13 with Thursday 10 free, then a ready plan from Mon 14
const a = plan('a', [slot('2026-12-07', 'A'), slot('2026-12-08', 'B', true), slot('2026-12-09', 'C'), slot('2026-12-11', 'D'), slot('2026-12-12', 'E')])
const next = plan('n', [slot('2026-12-14', 'X'), slot('2026-12-15', 'Y')], 'locked')

describe('moveDinner', () => {
  it('moves a dinner to a free date and keeps the others', () => {
    const r = ok(moveDinner([a, next], a, '2026-12-08', '2026-12-10', today))
    expect(shape(r.slots)).toEqual(['07:A', '09:C', '10:B', '11:D', '12:E'])
    expect(r.slots.find((s) => s.date === '2026-12-10')!.locked).toBe(true)
    expect(r.slots.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('swaps dishes with a dinner in the same plan', () => {
    const r = ok(moveDinner([a, next], a, '2026-12-07', '2026-12-12', today))
    expect(shape(r.slots)).toEqual(['07:E', '08:B', '09:C', '11:D', '12:A'])
    expect(oneDinnerPerDate(r.slots)).toBe(true)
  })
  it('moves past the end of the plan, which then grows', () => {
    const r = ok(moveDinner([a], a, '2026-12-09', '2026-12-13', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '11:D', '12:E', '13:C'])
  })
  it('refuses a date in another plan, the past, or a past dinner', () => {
    expect(moveDinner([a, next], a, '2026-12-08', '2026-12-14', today)).toHaveProperty('refused')
    expect(moveDinner([a], a, '2026-12-08', '2026-12-06', today)).toHaveProperty('refused')
    expect(moveDinner([a], a, '2026-12-07', '2026-12-10', '2026-12-08')).toHaveProperty('refused')
  })
  it('refuses a ready plan', () => {
    expect(moveDinner([next], next, '2026-12-14', '2026-12-16', today)).toHaveProperty('refused')
  })
})

describe('moveChoices', () => {
  it('offers free dates and same-plan dinners, never the dinner itself or other plans', () => {
    const c = moveChoices([a, next], a, '2026-12-08', today, 10)
    const okDates = c.filter((x) => x.ok).map((x) => x.date.slice(8))
    expect(okDates).toEqual(['07', '09', '10', '11', '12', '13', '16'])
    expect(c.find((x) => x.date === '2026-12-14')).toMatchObject({ dish: 'X', ok: false })
  })
})

describe('pushDay', () => {
  it('pushes a dinner and every later one to the next dinner day, keeping the free day free', () => {
    const r = ok(pushDay([a], a, '2026-12-09', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '11:C', '12:D', '13:E'])
    expect(r.slots.some((s) => s.date === '2026-12-10')).toBe(false)
    expect(r.slots.find((s) => s.date === '2026-12-09')).toBeUndefined()
  })
  it('keeps the dishes before the pushed one where they are', () => {
    const r = ok(pushDay([a], a, '2026-12-12', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '09:C', '11:D', '13:E'])
  })
  it('refuses when the day after the plan is in the next plan', () => {
    const tight = plan('t', [slot('2026-12-12', 'P'), slot('2026-12-13', 'Q')])
    expect(pushDay([tight, next], tight, '2026-12-12', today)).toEqual({ refused: 'Man 14. er i næste madplan.' })
  })
  it('refuses past dinners and ready plans', () => {
    expect(pushDay([a], a, '2026-12-07', '2026-12-08')).toHaveProperty('refused')
    expect(pushDay([next], next, '2026-12-14', today)).toHaveProperty('refused')
  })
})

describe('reorderDinners', () => {
  it('drags right: the dinners in between move one dinner day earlier', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-08', '2026-12-12', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:C', '09:D', '11:E', '12:B'])
    expect(r.slots.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('drags left: the dinners in between move one dinner day later', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-12', '2026-12-07', today))
    expect(shape(r.slots)).toEqual(['07:E', '08:A', '09:B', '11:C', '12:D'])
  })
  it('swaps neighbours', () => {
    expect(shape(ok(reorderDinners([a], a, '2026-12-07', '2026-12-08', today)).slots)).toEqual(['07:B', '08:A', '09:C', '11:D', '12:E'])
    expect(shape(ok(reorderDinners([a], a, '2026-12-08', '2026-12-07', today)).slots)).toEqual(['07:B', '08:A', '09:C', '11:D', '12:E'])
  })
  it('skips free days, which stay free', () => {
    const r = ok(reorderDinners([a], a, '2026-12-07', '2026-12-11', today))
    expect(shape(r.slots)).toEqual(['07:B', '08:C', '09:D', '11:A', '12:E'])
    expect(r.slots.some((s) => s.date === '2026-12-10')).toBe(false)
  })
  it('fills a free day it is dropped on and moves nothing else', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-07', '2026-12-10', today))
    expect(shape(r.slots)).toEqual(['08:B', '09:C', '10:A', '11:D', '12:E'])
    expect(r.moved).toEqual([dayNo('2026-12-10')])
  })
  it('never moves past dinners', () => {
    const r = ok(reorderDinners([a], a, '2026-12-12', '2026-12-08', '2026-12-08'))
    expect(shape(r.slots)).toEqual(['07:A', '08:E', '09:B', '11:C', '12:D'])
    expect(reorderDinners([a], a, '2026-12-09', '2026-12-07', '2026-12-08')).toHaveProperty('refused')
    expect(reorderDinners([a], a, '2026-12-07', '2026-12-09', '2026-12-08')).toHaveProperty('refused')
  })
  it('keeps every slot whole, pin included', () => {
    const r = ok(reorderDinners([a], a, '2026-12-08', '2026-12-12', today))
    expect(r.slots.find((s) => s.date === '2026-12-12')).toMatchObject({ main: { name: 'B' }, locked: true })
    expect(r.slots.filter((s) => s.locked)).toHaveLength(1)
  })
  it('refuses other plans, ready plans and the same day', () => {
    expect(reorderDinners([a, next], a, '2026-12-12', '2026-12-14', today)).toHaveProperty('refused')
    expect(reorderDinners([next], next, '2026-12-14', '2026-12-15', today)).toHaveProperty('refused')
    expect(reorderDinners([a], a, '2026-12-08', '2026-12-08', today)).toHaveProperty('refused')
  })
  it('gives the same date changes as the drag preview', () => {
    expect(reorderMoves([a], a, '2026-12-08', '2026-12-12', today)).toEqual({
      moves: [['2026-12-09', '2026-12-08'], ['2026-12-11', '2026-12-09'], ['2026-12-12', '2026-12-11'], ['2026-12-08', '2026-12-12']],
    })
  })
})

describe('closeGap', () => {
  it('closes a free day in the middle: every later dinner comes a day earlier', () => {
    const r = ok(closeGap(a, '2026-12-10', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '09:C', '10:D', '11:E'])
    expect(r.slots.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('keeps a later free day in place relative to the dinners', () => {
    const two = plan('t', [slot('2026-12-07', 'A'), slot('2026-12-09', 'B', true), slot('2026-12-11', 'C')])
    const r = ok(closeGap(two, '2026-12-08', today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '10:C'])
    expect(r.slots[1].locked).toBe(true)
  })
  it('closes a free day right before the last dinner', () => {
    const end = plan('e', [slot('2026-12-07', 'A'), slot('2026-12-08', 'B'), slot('2026-12-10', 'C')])
    expect(shape(ok(closeGap(end, '2026-12-09', today)).slots)).toEqual(['07:A', '08:B', '09:C'])
  })
  it('refuses a dinner, a day outside the plan, a past day and a ready plan', () => {
    expect(closeGap(a, '2026-12-09', today)).toHaveProperty('refused')
    expect(closeGap(a, '2026-12-13', today)).toHaveProperty('refused')
    expect(closeGap(a, '2026-12-10', '2026-12-11')).toHaveProperty('refused')
    expect(closeGap({ ...a, status: 'locked' }, '2026-12-10', today)).toHaveProperty('refused')
  })
})

describe('planForDate', () => {
  it('picks the plan whose span holds the date', () => {
    expect(planForDate([a, next], '2026-12-10')?.id).toBe('a')
  })
  it('falls back to the nearest earlier plan', () => {
    expect(planForDate([a, next], '2026-12-13')?.id).toBe('a')
    expect(planForDate([a, next], '2026-12-20')?.id).toBe('n')
    expect(planForDate([a, next], '2026-12-01')).toBeNull()
  })
})

describe('addDates', () => {
  it('adds an empty dinner on a free date inside the plan', () => {
    const r = ok(addDates([a, next], a, ['2026-12-10'], today))
    expect(shape(r.slots)).toEqual(['07:A', '08:B', '09:C', '10:-', '11:D', '12:E'])
    expect(r.moved).toEqual([dayNo('2026-12-10')])
  })
  it('refuses taken and past dates and ready plans', () => {
    expect(addDates([a, next], a, ['2026-12-14'], today)).toHaveProperty('refused')
    expect(addDates([a], a, ['2026-12-06'], today)).toHaveProperty('refused')
    expect(addDates([next], next, ['2026-12-16'], today)).toHaveProperty('refused')
  })
})

describe('moreDays', () => {
  it('adds the next free date after the last dinner', () => {
    const r = ok(moreDays([a, next], a, 1, today))
    expect(shape(r.slots).at(-1)).toBe('13:-')
  })
  it('stops before the next plan', () => {
    const r = ok(moreDays([a, next], a, 3, today))
    expect(shape(r.slots).slice(-2)).toEqual(['12:E', '13:-'])
    const full = { ...a, slots: [...a.slots, slot('2026-12-13', 'F')] }
    expect(moreDays([full, next], full, 1, today)).toEqual({ refused: 'Man 14. er i næste madplan.' })
  })
  it('starts today when the plan is all past', () => {
    const old = plan('o', [slot('2026-12-01', 'Z')])
    expect(shape(ok(moreDays([old], old, 1, today)).slots)).toEqual(['01:Z', '07:-'])
  })
})

describe('removeDinner', () => {
  it('drops only that date', () => {
    expect(shape(removeDinner(a, '2026-12-09'))).toEqual(['07:A', '08:B', '11:D', '12:E'])
  })
})

describe('earlierDay', () => {
  const later = plan('l', [slot('2026-12-16', 'P'), slot('2026-12-17', 'Q')])
  it('adds the free date before the first dinner', () => {
    expect(dayBefore([later], later, today)).toBe('2026-12-15')
    expect(shape(ok(earlierDay([later], later, today)).slots)).toEqual(['15:-', '16:P', '17:Q'])
  })
  it('never goes into the past', () => {
    expect(dayBefore([a], a, today)).toBeNull()
    expect(earlierDay([a], a, today)).toEqual({ refused: 'Kan ikke tilføje en dag før.' })
  })
  it('stops at a dinner in the previous plan', () => {
    const after = plan('b', [slot('2026-12-16', 'P')])
    const before = plan('p', [slot('2026-12-15', 'X')], 'locked')
    expect(dayBefore([before, after], after, today)).toBeNull()
  })
  it('only grows a draft', () => {
    const ready = plan('r', [slot('2026-12-16', 'P')], 'locked')
    expect(dayBefore([ready], ready, today)).toBeNull()
  })
})

describe("another plan's free evening", () => {
  const b = plan('b', [slot('2026-12-16', 'P'), slot('2026-12-17', 'Q')])
  it('takes no dinner moved, added or pushed onto it', () => {
    expect(moveDinner([a, b], b, '2026-12-16', '2026-12-10', today)).toHaveProperty('refused')
    expect(reorderMoves([a, b], b, '2026-12-16', '2026-12-10', today)).toHaveProperty('refused')
    expect(addDates([a, b], b, ['2026-12-10'], today)).toHaveProperty('refused')
    expect(moveChoices([a, b], b, '2026-12-16', today, 7).find((c) => c.date === '2026-12-10')!.ok).toBe(false)
  })
  it('stays open to the plan it belongs to', () => {
    expect(shape(ok(addDates([a, b], a, ['2026-12-10'], today)).slots)).toContain('10:-')
    expect(moveChoices([a, b], a, '2026-12-07', today, 7).find((c) => c.date === '2026-12-10')!.ok).toBe(true)
  })
})
