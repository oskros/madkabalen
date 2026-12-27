import { describe, expect, it } from 'vitest'
import { addDates, closeGap, freeDayBefore, addDayBefore, addDaysAfter, reorderDinners, reorderMoves, moveChoices, moveDinner, planForDate, pushDinners, pushHint, pushMissed, isMissed, missedHint, type Pushed, pushTarget, removeDinner, type Adjusted } from './adjust'
import { dayNo } from './dates'
import { overLimit, planDiets } from './planner'
import type { Dinner } from './types'
import { dinner, dish, plan } from './testFixtures'

const dinnerAt = (date: string, name: string | null, kept = false) => dinner(date, name, { kept })

const today = '2026-12-07'
const ok = (r: Adjusted) => {
  if ('refused' in r) throw new Error(r.refused)
  return r
}
const shape = (dinners: Dinner[]) => dinners.map((s) => `${s.date.slice(8)}:${s.main?.name ?? '-'}`)
const oneDinnerPerDate = (all: Dinner[]) => new Set(all.map((s) => s.date)).size === all.length

// Mon 7 to Sun 13 with Thursday 10 free, then a ready plan from Mon 14
const a = plan('a', [dinnerAt('2026-12-07', 'A'), dinnerAt('2026-12-08', 'B', true), dinnerAt('2026-12-09', 'C'), dinnerAt('2026-12-11', 'D'), dinnerAt('2026-12-12', 'E')])
const next = plan('n', [dinnerAt('2026-12-14', 'X'), dinnerAt('2026-12-15', 'Y')], 'locked')

describe('moveDinner', () => {
  it('moves a dinner to a free date and keeps the others', () => {
    const r = ok(moveDinner([a, next], a, '2026-12-08', '2026-12-10', today))
    expect(shape(r.dinners)).toEqual(['07:A', '09:C', '10:B', '11:D', '12:E'])
    expect(r.dinners.find((s) => s.date === '2026-12-10')!.kept).toBe(true)
    expect(r.dinners.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('swaps dishes with a dinner in the same plan', () => {
    const r = ok(moveDinner([a, next], a, '2026-12-07', '2026-12-12', today))
    expect(shape(r.dinners)).toEqual(['07:E', '08:B', '09:C', '11:D', '12:A'])
    expect(oneDinnerPerDate(r.dinners)).toBe(true)
  })
  it('moves past the end of the plan, which then grows', () => {
    const r = ok(moveDinner([a], a, '2026-12-09', '2026-12-13', today))
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '11:D', '12:E', '13:C'])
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

describe('pushHint', () => {
  it('names the range of dinners that move and where they land, with real short day names', () => {
    expect(pushHint(a, '2026-12-07')).toBe('man-lør → tir-søn')
  })
  it('skips a free date, as Skub en dag does', () => {
    expect(pushTarget(a, '2026-12-09')).toBe('2026-12-11')
    expect(pushHint(a, '2026-12-09')).toBe('ons-lør → fre-søn')
  })
  it('lands the last dinner the day after the plan', () => {
    expect(pushTarget(a, '2026-12-12')).toBe('2026-12-13')
    expect(pushHint(a, '2026-12-12')).toBe('lør → søn')
  })
  it('matches where pushDinners puts the dinner', () => {
    for (const from of ['2026-12-07', '2026-12-09', '2026-12-12']) {
      const r = ok(pushDinners([a], a, from, today))
      const moved = r.dinners.find((s) => s.main?.name === a.dinners.find((d) => d.date === from)!.main!.name)!
      expect(moved.date).toBe(pushTarget(a, from))
    }
  })
})

describe('pushDinners', () => {
  it('pushes a dinner and every later one to the next dinner day, keeping the free day free', () => {
    const r = ok(pushDinners([a], a, '2026-12-09', today))
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '11:C', '12:D', '13:E'])
    expect(r.dinners.some((s) => s.date === '2026-12-10')).toBe(false)
    expect(r.dinners.find((s) => s.date === '2026-12-09')).toBeUndefined()
  })
  it('keeps the dishes before the pushed one where they are', () => {
    const r = ok(pushDinners([a], a, '2026-12-12', today))
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '09:C', '11:D', '13:E'])
  })
  it('refuses when the day after the plan is in the next plan', () => {
    const tight = plan('t', [dinnerAt('2026-12-12', 'P'), dinnerAt('2026-12-13', 'Q')])
    expect(pushDinners([tight, next], tight, '2026-12-12', today)).toEqual({ refused: 'Man 14. er i næste madplan.' })
  })
  it('refuses past dinners and ready plans', () => {
    expect(pushDinners([a], a, '2026-12-07', '2026-12-08')).toHaveProperty('refused')
    expect(pushDinners([next], next, '2026-12-14', today)).toHaveProperty('refused')
  })
})

describe('pushMissed', () => {
  // Sat 5 never made, Sun 6 rated that evening, then Mon 7 (today) to Thu 11 with Wednesday 9 free
  const rated = dinner('2026-12-06', 'U', { main: dish('U', { rating: 4 }) })
  const m = plan('m', [dinnerAt('2026-12-05', 'S'), rated, dinnerAt('2026-12-07', 'M'), dinnerAt('2026-12-08', 'T'), dinnerAt('2026-12-10', 'W')])
  const none = new Map<string, string>()
  const pushed = (r: Pushed) => {
    if ('refused' in r) throw new Error(r.refused)
    return r
  }
  const shapes = (r: Pushed) => pushed(r).changes.map((c) => `${c.plan.id} ${shape(c.dinners).join(' ')}`)

  it('lands a dinner missed two days ago on today and pushes today and later along, keeping free days free', () => {
    const r = pushMissed([m], m, '2026-12-05', today, today)
    expect(shapes(r)).toEqual(['m 06:U 07:S 08:M 10:T 11:W'])
    expect(pushed(r).changes[0].dinners.every((s) => s.day === dayNo(s.date))).toBe(true)
    expect(missedHint(r, today)).toBe('lør-tor → i dag-fre')
  })
  it('lands yesterday\'s missed dinner on today', () => {
    const y = plan('y', [dinnerAt('2026-12-06', 'U'), dinnerAt('2026-12-07', 'M'), dinnerAt('2026-12-08', 'T')])
    expect(shapes(pushMissed([y], y, '2026-12-06', today, today))).toEqual(['y 07:U 08:M 09:T'])
  })
  it('lands on tomorrow once tonight is eaten, leaving tonight alone', () => {
    const r = pushMissed([m], m, '2026-12-05', '2026-12-08', today)
    expect(shapes(r)).toEqual(['m 06:U 07:M 08:S 10:T 11:W'])
    expect(missedHint(r, today)).toBe('lør-tor → i morgen-fre')
  })
  it('fills a free start day without moving the others', () => {
    const r = pushMissed([m], m, '2026-12-05', '2026-12-09', today)
    expect(shapes(r)).toEqual(['m 06:U 07:M 08:T 09:S 10:W'])
    expect(missedHint(r, today)).toBe('lør → ons')
  })
  it('locks a dinner only by a rating given since its date', () => {
    expect(isMissed(rated, today, none)).toBe(false)
    expect(isMissed(rated, today, new Map([['U', '2026-12-06']]))).toBe(false)
    expect(isMissed(rated, today, new Map([['U', '2026-11-20']]))).toBe(true)
    const side = dinner('2026-12-06', 'U', { side: dish('V', { rating: 3 }) })
    expect(isMissed(side, today, new Map([['V', '2026-12-07']]))).toBe(false)
    expect(isMissed(dinnerAt('2026-11-29', 'O'), today, none)).toBe(false)
    const old = plan('o', [dinnerAt('2026-11-29', 'O'), dinnerAt('2026-12-07', 'M')])
    expect(pushMissed([old], old, '2026-11-29', today, today)).toEqual({ refused: 'Kan ikke skubbes.' })
  })
  it('asks for Redigér first on a ready plan', () => {
    const locked = { ...m, status: 'locked' as const }
    expect(pushMissed([locked], locked, '2026-12-05', today, today)).toEqual({ refused: 'Redigér madplanen først.' })
  })
  it('refuses when the plan would grow into a ready plan', () => {
    const tight = plan('t', [dinnerAt('2026-12-06', 'S'), dinnerAt('2026-12-07', 'M'), dinnerAt('2026-12-13', 'Q')])
    expect(pushMissed([tight, next], tight, '2026-12-06', today, today)).toEqual({ refused: 'Man 14. er i en låst madplan.' })
  })
  it('pushes on into a following draft plan, later plan first, and through a third', () => {
    // the owner's case: tonkatsu Wed 23 missed, 24-26 free, today Sun 27, a draft from Tue 29 and another from Sun 3
    const day = '2026-12-27'
    const a = plan('a', [dinnerAt('2026-12-22', 'H'), dinnerAt('2026-12-23', 'Tonkatsu'), dinnerAt('2026-12-27', 'Kikaerter'), dinnerAt('2026-12-28', 'Citron')], 'draft')
    const b = plan('b', [dinnerAt('2026-12-29', 'Filo'), dinnerAt('2026-12-30', 'Moules'), dinnerAt('2027-01-01', 'Nudler'), dinnerAt('2027-01-02', 'Pita')])
    const c = plan('c', [dinnerAt('2027-01-03', 'X'), dinnerAt('2027-01-04', 'Y')])
    const r = pushMissed([a, b, c], a, '2026-12-23', day, day)
    expect(shapes(r)).toEqual([
      'c 04:X 05:Y',
      'b 30:Filo 01:Moules 02:Nudler 03:Pita',
      'a 22:H 27:Tonkatsu 28:Kikaerter 29:Citron',
    ])
    expect(missedHint(r, day)).toBe('ons-man 4. → i dag-tir 5.')
    const all = pushed(r).changes.flatMap((x) => x.dinners)
    expect(oneDinnerPerDate(all)).toBe(true)
  })
  it('stops at a ready plan further along the chain', () => {
    const day = '2026-12-27'
    const a = plan('a', [dinnerAt('2026-12-23', 'Tonkatsu'), dinnerAt('2026-12-27', 'K')])
    const b = plan('b', [dinnerAt('2026-12-28', 'F')])
    const c = plan('c', [dinnerAt('2026-12-29', 'X')], 'locked')
    expect(pushMissed([a, b, c], a, '2026-12-23', day, day)).toEqual({ refused: 'Tir 29. er i en låst madplan.' })
  })
  it('refuses a start day in a ready plan', () => {
    const ended = plan('e', [dinnerAt('2026-12-05', 'S'), dinnerAt('2026-12-06', 'U')])
    const now = plan('n2', [dinnerAt('2026-12-07', 'M')], 'locked')
    expect(pushMissed([ended, now], ended, '2026-12-05', today, today)).toEqual({ refused: 'Man 7. er i en låst madplan.' })
  })
})

describe('reorderDinners', () => {
  it('drags right: the dinners in between move one dinner day earlier', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-08', '2026-12-12', today))
    expect(shape(r.dinners)).toEqual(['07:A', '08:C', '09:D', '11:E', '12:B'])
    expect(r.dinners.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('drags left: the dinners in between move one dinner day later', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-12', '2026-12-07', today))
    expect(shape(r.dinners)).toEqual(['07:E', '08:A', '09:B', '11:C', '12:D'])
  })
  it('swaps neighbours', () => {
    expect(shape(ok(reorderDinners([a], a, '2026-12-07', '2026-12-08', today)).dinners)).toEqual(['07:B', '08:A', '09:C', '11:D', '12:E'])
    expect(shape(ok(reorderDinners([a], a, '2026-12-08', '2026-12-07', today)).dinners)).toEqual(['07:B', '08:A', '09:C', '11:D', '12:E'])
  })
  it('skips free days, which stay free', () => {
    const r = ok(reorderDinners([a], a, '2026-12-07', '2026-12-11', today))
    expect(shape(r.dinners)).toEqual(['07:B', '08:C', '09:D', '11:A', '12:E'])
    expect(r.dinners.some((s) => s.date === '2026-12-10')).toBe(false)
  })
  it('fills a free day it is dropped on and moves nothing else', () => {
    const r = ok(reorderDinners([a, next], a, '2026-12-07', '2026-12-10', today))
    expect(shape(r.dinners)).toEqual(['08:B', '09:C', '10:A', '11:D', '12:E'])
    expect(r.moved).toEqual([dayNo('2026-12-10')])
  })
  it('never moves past dinners', () => {
    const r = ok(reorderDinners([a], a, '2026-12-12', '2026-12-08', '2026-12-08'))
    expect(shape(r.dinners)).toEqual(['07:A', '08:E', '09:B', '11:C', '12:D'])
    expect(reorderDinners([a], a, '2026-12-09', '2026-12-07', '2026-12-08')).toHaveProperty('refused')
    expect(reorderDinners([a], a, '2026-12-07', '2026-12-09', '2026-12-08')).toHaveProperty('refused')
  })
  it('keeps every dinnerAt whole, pin included', () => {
    const r = ok(reorderDinners([a], a, '2026-12-08', '2026-12-12', today))
    expect(r.dinners.find((s) => s.date === '2026-12-12')).toMatchObject({ main: { name: 'B' }, kept: true })
    expect(r.dinners.filter((s) => s.kept)).toHaveLength(1)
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
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '09:C', '10:D', '11:E'])
    expect(r.dinners.every((s) => s.day === dayNo(s.date))).toBe(true)
  })
  it('keeps a later free day in place relative to the dinners', () => {
    const two = plan('t', [dinnerAt('2026-12-07', 'A'), dinnerAt('2026-12-09', 'B', true), dinnerAt('2026-12-11', 'C')])
    const r = ok(closeGap(two, '2026-12-08', today))
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '10:C'])
    expect(r.dinners[1].kept).toBe(true)
  })
  it('closes a free day right before the last dinner', () => {
    const end = plan('e', [dinnerAt('2026-12-07', 'A'), dinnerAt('2026-12-08', 'B'), dinnerAt('2026-12-10', 'C')])
    expect(shape(ok(closeGap(end, '2026-12-09', today)).dinners)).toEqual(['07:A', '08:B', '09:C'])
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
    expect(shape(r.dinners)).toEqual(['07:A', '08:B', '09:C', '10:-', '11:D', '12:E'])
    expect(r.moved).toEqual([dayNo('2026-12-10')])
  })
  it('refuses taken and past dates and ready plans', () => {
    expect(addDates([a, next], a, ['2026-12-14'], today)).toHaveProperty('refused')
    expect(addDates([a], a, ['2026-12-06'], today)).toHaveProperty('refused')
    expect(addDates([next], next, ['2026-12-16'], today)).toHaveProperty('refused')
  })
})

describe('addDaysAfter', () => {
  it('adds the next free date after the last dinner', () => {
    const r = ok(addDaysAfter([a, next], a, 1, today))
    expect(shape(r.dinners).at(-1)).toBe('13:-')
  })
  it('stops before the next plan', () => {
    const r = ok(addDaysAfter([a, next], a, 3, today))
    expect(shape(r.dinners).slice(-2)).toEqual(['12:E', '13:-'])
    const full = { ...a, dinners: [...a.dinners, dinnerAt('2026-12-13', 'F')] }
    expect(addDaysAfter([full, next], full, 1, today)).toEqual({ refused: 'Man 14. er i næste madplan.' })
  })
  it('starts today when the plan is all past', () => {
    const old = plan('o', [dinnerAt('2026-12-01', 'Z')])
    expect(shape(ok(addDaysAfter([old], old, 1, today)).dinners)).toEqual(['01:Z', '07:-'])
  })
})

describe('removeDinner', () => {
  it('drops only that date', () => {
    expect(shape(removeDinner(a, '2026-12-09'))).toEqual(['07:A', '08:B', '11:D', '12:E'])
  })
})

describe('addDayBefore', () => {
  const later = plan('l', [dinnerAt('2026-12-16', 'P'), dinnerAt('2026-12-17', 'Q')])
  it('adds the free date before the first dinner', () => {
    expect(freeDayBefore([later], later, today)).toBe('2026-12-15')
    expect(shape(ok(addDayBefore([later], later, today)).dinners)).toEqual(['15:-', '16:P', '17:Q'])
  })
  it('never goes into the past', () => {
    expect(freeDayBefore([a], a, today)).toBeNull()
    expect(addDayBefore([a], a, today)).toEqual({ refused: 'Kan ikke tilføje en dag før.' })
  })
  it('stops at a dinner in the previous plan', () => {
    const after = plan('b', [dinnerAt('2026-12-16', 'P')])
    const before = plan('p', [dinnerAt('2026-12-15', 'X')], 'locked')
    expect(freeDayBefore([before, after], after, today)).toBeNull()
  })
  it('only grows a draft', () => {
    const ready = plan('r', [dinnerAt('2026-12-16', 'P')], 'locked')
    expect(freeDayBefore([ready], ready, today)).toBeNull()
  })
})

describe("another plan's free evening", () => {
  const b = plan('b', [dinnerAt('2026-12-16', 'P'), dinnerAt('2026-12-17', 'Q')])
  it('takes no dinner moved, added or pushed onto it', () => {
    expect(moveDinner([a, b], b, '2026-12-16', '2026-12-10', today)).toHaveProperty('refused')
    expect(reorderMoves([a, b], b, '2026-12-16', '2026-12-10', today)).toHaveProperty('refused')
    expect(addDates([a, b], b, ['2026-12-10'], today)).toHaveProperty('refused')
    expect(moveChoices([a, b], b, '2026-12-16', today, 7).find((c) => c.date === '2026-12-10')!.ok).toBe(false)
  })
  it('stays open to the plan it belongs to', () => {
    expect(shape(ok(addDates([a, b], a, ['2026-12-10'], today)).dinners)).toContain('10:-')
    expect(moveChoices([a, b], a, '2026-12-07', today, 7).find((c) => c.date === '2026-12-10')!.ok).toBe(true)
  })
})

describe('time limits after a move', () => {
  const timed = (date: string, name: string, active: number, passive: number | null = null) =>
    dinner(date, null, { main: dish(name, { active_minutes: active, passive_minutes: passive }) })
  const limited = {
    ...plan('l', [timed('2026-12-07', 'Æg', 20), timed('2026-12-08', 'Pasta', 25), timed('2026-12-09', 'Dahl', 30, 10)]),
    settings: { ...plan('l', []).settings, days: 3, limits: { '2026-12-07': 30, '2026-12-08': 30 } },
  }
  const flagged = (dinners: Dinner[]) => dinners.filter((s) => overLimit(s, limited.settings)).map((s) => `${s.date.slice(8)}:${s.main!.name}:${overLimit(s, limited.settings)}`)

  it('flags nothing while every dish fits its evening', () => {
    expect(flagged(limited.dinners)).toEqual([])
  })
  it('Skub en dag flags the evening a longer dish lands on', () => {
    const sunday = { ...limited, dinners: [timed('2026-12-06', 'Dahl', 30, 10), ...limited.dinners.slice(0, 2)] }
    expect(flagged(sunday.dinners)).toEqual([])
    const r = ok(pushDinners([sunday], sunday, '2026-12-06', '2026-12-06'))
    expect(shape(r.dinners)).toEqual(['07:Dahl', '08:Æg', '09:Pasta'])
    expect(flagged(r.dinners)).toEqual(['07:Dahl:30'])
  })
  it('flags a swap between days', () => {
    expect(flagged(ok(moveDinner([limited], limited, '2026-12-09', '2026-12-07', today)).dinners)).toEqual(['07:Dahl:30'])
  })
  it('flags a drag and a closed gap', () => {
    expect(flagged(ok(reorderDinners([limited], limited, '2026-12-09', '2026-12-08', today)).dinners)).toEqual(['08:Dahl:30'])
    const gap = { ...limited, dinners: [limited.dinners[0], timed('2026-12-10', 'Dahl', 30, 10)] }
    expect(flagged(gap.dinners)).toEqual([])
    const closed = ok(closeGap(gap, '2026-12-08', today))
    expect(flagged(closed.dinners)).toEqual([])
    const closedTwice = ok(closeGap({ ...gap, dinners: closed.dinners }, '2026-12-08', today))
    expect(flagged(closedTwice.dinners)).toEqual(['08:Dahl:30'])
  })
  it('never flags an evening without a limit, an empty dinner or a dish with unknown time', () => {
    expect(overLimit(timed('2026-12-09', 'Dahl', 30, 10), limited.settings)).toBeNull()
    expect(overLimit(dinner('2026-12-07', null), limited.settings)).toBeNull()
    expect(overLimit(timed('2026-12-07', 'Ukendt', 0, 90), limited.settings)).toBeNull()
    expect(overLimit(timed('2026-12-07', 'Præcis', 30), limited.settings)).toBeNull()
  })
  it('diet days follow the dishes, so a move never puts a dish on a vegetarian evening', () => {
    const veg = (date: string, name: string) => dinner(date, null, { main: dish(name, { is_vegetarian: true }) })
    const mixed = { ...plan('v', [dinnerAt('2026-12-07', 'Kylling'), veg('2026-12-08', 'Linser'), dinnerAt('2026-12-09', 'Laks')]), settings: { ...plan('v', []).settings, days: 3, vegDays: 1 } }
    const r = ok(pushDinners([mixed], mixed, '2026-12-07', today))
    const diets = planDiets(r.dinners, mixed.settings)
    expect([...diets].map(([day, diet]) => [r.dinners.find((s) => s.day === day)!.main!.name, diet])).toEqual([['Linser', 'veg']])
  })
})
