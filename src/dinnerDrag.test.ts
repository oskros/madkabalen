import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { dateAt, dropDates, dropText, edgeScroll, offsets, scrolled, within, type Box } from './dinnerDrag'
import { dayNo } from './dates'
import { defaultSettings, type Recipe, type Slot } from './types'

const recipe = (name: string) => ({ id: name, name }) as Recipe
const slot = (date: string, name: string): Slot => ({ day: dayNo(date), date, main: recipe(name), side: null, locked: false })
const plan = (id: string, slots: Slot[], status: Plan['status'] = 'draft'): Plan => ({ id, status, settings: defaultSettings, slots })

const today = '2026-12-08'
// Sun 6 to Sat 12 with Thursday 10 skipped, then a ready plan from Sun 13
const a = plan('a', [slot('2026-12-06', 'A'), slot('2026-12-07', 'B'), slot('2026-12-08', 'C'), slot('2026-12-09', 'D'), slot('2026-12-11', 'E'), slot('2026-12-12', 'F')])
const next = plan('n', [slot('2026-12-13', 'X')], 'locked')

describe('dropDates', () => {
  it('offers the other dinners and free days in the plan from today on, not past days or the next plan', () => {
    expect([...dropDates([a, next], a, '2026-12-09', today)].map((d) => d.slice(8))).toEqual(['08', '10', '11', '12'])
  })
  it('offers nothing in a ready plan', () => {
    expect(dropDates([next], next, '2026-12-13', today).size).toBe(0)
  })
  it('offers nothing once the plan is over', () => {
    expect(dropDates([a], a, '2026-12-12', '2026-12-20').size).toBe(0)
  })
})

describe('dateAt', () => {
  const boxes: Box[] = [
    { date: '2026-12-08', left: 0, top: 0, right: 100, bottom: 50 },
    { date: '2026-12-09', left: 0, top: 62, right: 100, bottom: 112 },
  ]
  it('finds the box under the pointer', () => {
    expect(dateAt(boxes, 50, 80)).toBe('2026-12-09')
  })
  it('counts a few pixels around a box as inside it', () => {
    expect(dateAt(boxes, 50, 53)).toBe('2026-12-08')
  })
  it('finds nothing in the middle of the gap or outside', () => {
    expect(dateAt(boxes, 50, 56)).toBeNull()
    expect(dateAt(boxes, 200, 20)).toBeNull()
  })
})

describe('edgeScroll', () => {
  it('stays still away from the edges', () => {
    expect(edgeScroll(400, 800)).toBe(0)
  })
  it('scrolls up near the top and down near the bottom, faster closer to the edge', () => {
    expect(edgeScroll(60, 800)).toBeLessThan(0)
    expect(edgeScroll(0, 800)).toBe(-16)
    expect(edgeScroll(790, 800)).toBeGreaterThan(edgeScroll(740, 800))
    expect(edgeScroll(900, 800)).toBe(16)
  })
})

describe('within', () => {
  const boxes: Box[] = [
    { date: '2026-12-08', left: 0, top: 0, right: 100, bottom: 50 },
    { date: '2026-12-09', left: 112, top: 0, right: 212, bottom: 50 },
  ]
  it('counts the gutter between cards as inside, but not beyond the cards', () => {
    expect(within(boxes, 106, 20)).toBe(true)
    expect(within(boxes, 106, 80)).toBe(false)
    expect(within([], 0, 0)).toBe(false)
  })
})

describe('scrolled', () => {
  it('moves the boxes up as the page scrolls down', () => {
    expect(scrolled([{ date: 'd', left: 0, top: 100, right: 10, bottom: 150 }], 30)).toEqual([{ date: 'd', left: 0, top: 70, right: 10, bottom: 120 }])
  })
})

describe('offsets', () => {
  const boxes: Box[] = ['08', '09', '10', '11'].map((d, i) => ({ date: `2026-12-${d}`, left: i * 110, top: 0, right: i * 110 + 100, bottom: 50 }))
  it('slides each displaced card onto the box of its new date, but not the dragged one', () => {
    const moves: [string, string][] = [['2026-12-09', '2026-12-08'], ['2026-12-11', '2026-12-09'], ['2026-12-08', '2026-12-11']]
    expect([...offsets(boxes, moves, '2026-12-08')]).toEqual([['2026-12-09', { x: -110, y: 0 }], ['2026-12-11', { x: -220, y: 0 }]])
  })
})

describe('dropText', () => {
  it('names the day moved to', () => {
    expect(dropText('2026-12-10')).toBe('Flyttet til tor 10.')
  })
})
