import { describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { planDiets } from './planner'
import { changedDays, isDiscardable, markSaved, isPickable, chunkRows, contextFor, dateStrip, defaultStart, draftDinners, fewerMisses, isOpenPlan, isSkipped, leadingRows, planRows, ratedCount, ratedSoFar, stripRange } from './plans'
import { DEFAULT_PLAN_SETTINGS } from './types'
import { dinner, dish, plan as planOf } from './testFixtures'

const plan = (id: string, dates: string[], status: Plan['status'] = 'draft') => planOf(id, dates.map((d) => dinner(d)), status)
const made = (p: Plan, createdOn: string): Plan => ({ ...p, createdOn })

// Monday 7 December 2026: a plan from Wednesday 9th to Sunday 20th with Thursday 10th and Tuesday 15th off.
const longPlan = () => plan('long', ['2026-12-09', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])

describe('retry with fresh pools', () => {
  const empties = (x: (string | null)[]) => x.filter((m) => !m).length
  it('keeps the retry only when it leaves fewer evenings empty', () => {
    expect(fewerMisses(['a', null, null], ['b', 'c', null], empties)).toEqual(['b', 'c', null])
    expect(fewerMisses(['a', 'b', null], [null, null, 'c'], empties)).toEqual(['a', 'b', null])
  })
  it('keeps the first try on a tie', () => {
    expect(fewerMisses(['a', null], [null, 'b'], empties)).toEqual(['a', null])
  })
})

describe('kept dinners in a draft', () => {
  const pinned = (status: Plan['status']) => {
    const p = plan('p', ['2026-12-09', '2026-12-10'], status)
    return { ...p, dinners: p.dinners.map((s) => ({ ...s, kept: true })) }
  }
  it('a draft keeps none, so Byt alle redoes every evening', () => {
    expect(draftDinners(pinned('draft')).map((s) => s.kept)).toEqual([false, false])
  })
  it('a saved plan keeps its flags', () => {
    expect(draftDinners(pinned('locked')).map((s) => s.kept)).toEqual([true, true])
  })
})

describe('plan rows', () => {
  it('shows every date from the first to the last dinner, with "Intet planlagt" gaps', () => {
    const rows = planRows(longPlan())
    expect(rows).toHaveLength(12)
    expect(rows.filter((r) => r.dinner)).toHaveLength(10)
    expect(rows.filter((r) => !r.dinner).map((r) => r.date)).toEqual(['2026-12-10', '2026-12-15'])
  })
  it('wraps a long plan after seven dinners, keeping free dates inside their row', () => {
    const chunks = chunkRows(planRows(longPlan()), 7)
    expect(chunks.map((c) => c.filter((r) => r.dinner).length)).toEqual([7, 3])
    expect(chunks[0].length).toBe(9)
  })
  it('counts a plan as open while any dinner is today or later', () => {
    expect(isOpenPlan(plan('a', ['2026-12-05', '2026-12-07']), '2026-12-07')).toBe(true)
    expect(isOpenPlan(plan('a', ['2026-12-05', '2026-12-06']), '2026-12-07')).toBe(false)
  })
})

describe('new plan defaults', () => {
  it('starts on the first free day from today, past the days a plan skipped', () => {
    expect(defaultStart([longPlan(), plan('old', ['2026-12-01'])], '2026-12-07')).toBe('2026-12-21')
    expect(defaultStart([longPlan()], '2026-12-09')).toBe('2026-12-21')
  })
  it('starts after the next plan when the days before it were left out', () => {
    const tueToFri = made(plan('a', ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'], 'locked'), '2026-12-13')
    expect(defaultStart([tueToFri], '2026-12-13')).toBe('2026-12-19')
    expect(defaultStart([tueToFri], '2026-12-14')).toBe('2026-12-19')
  })
  it('skips Monday when the plan was made on Sunday while still eating from the last one', () => {
    const last = plan('last', ['2026-12-11', '2026-12-12', '2026-12-13'], 'locked')
    const tueToFri = made(plan('a', ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'], 'locked'), '2026-12-13')
    expect(isSkipped([last, tueToFri], '2026-12-14', '2026-12-14')).toBe(true)
    expect(defaultStart([last, tueToFri], '2026-12-13', true)).toBe('2026-12-19')
    expect(defaultStart([last, tueToFri], '2026-12-14')).toBe('2026-12-19')
  })
  it('starts after a plan that begins tomorrow when today is free', () => {
    expect(defaultStart([made(plan('a', ['2026-12-14', '2026-12-15', '2026-12-16']), '2026-12-13')], '2026-12-13')).toBe('2026-12-17')
  })
  it('offers the gap between two plans first, on any day', () => {
    const plans = [made(plan('a', ['2026-12-17', '2026-12-18']), '2026-12-10'), made(plan('b', ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']), '2026-12-16')]
    expect(defaultStart(plans, '2026-12-16')).toBe('2026-12-19')
    expect(defaultStart(plans, '2026-12-17')).toBe('2026-12-19')
    expect(defaultStart(plans, '2026-12-19')).toBe('2026-12-19')
    expect(defaultStart(plans, '2026-12-21')).toBe('2026-12-21')
  })
  it('skips the days before a plan made with nothing planned in between', () => {
    expect(defaultStart([made(plan('ferie', ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']), '2026-12-09')], '2026-12-16')).toBe('2026-12-27')
  })
  it('offers the days after a plan that had dinners left when the next one was made', () => {
    const before = plan('a', ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'])
    const next = plan('b', ['2026-12-18', '2026-12-19'])
    expect(defaultStart([before, made(next, '2026-12-14')], '2026-12-16')).toBe('2026-12-16')
    expect(defaultStart([before, made(next, '2026-12-16')], '2026-12-16')).toBe('2026-12-20')
  })
  it('offers the gap after a plan that is still running', () => {
    const running = plan('a', ['2026-12-10', '2026-12-11', '2026-12-13'])
    const next = made(plan('b', ['2026-12-16', '2026-12-17']), '2026-12-09')
    expect(defaultStart([running, next], '2026-12-12')).toBe('2026-12-14')
  })
  it('starts today when nothing is planned ahead', () => {
    expect(defaultStart([], '2026-12-07')).toBe('2026-12-07')
    expect(defaultStart([plan('old', ['2026-12-01', '2026-12-06'])], '2026-12-07')).toBe('2026-12-07')
  })
  it('starts tomorrow once tonight is eaten', () => {
    expect(defaultStart([], '2026-12-13', true)).toBe('2026-12-14')
    expect(defaultStart([plan('a', ['2026-12-14'])], '2026-12-13', true)).toBe('2026-12-15')
    expect(defaultStart([made(plan('a', ['2026-12-15', '2026-12-16']), '2026-12-13')], '2026-12-13', true)).toBe('2026-12-17')
    expect(defaultStart([plan('a', ['2026-12-13']), made(plan('b', ['2026-12-16']), '2026-12-12')], '2026-12-13', true)).toBe('2026-12-14')
    expect(stripRange([], '2026-12-13', 0, true)).toEqual({ start: '2026-12-14', shown: 15, max: 28 })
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
    expect(stripRange([longPlan()], '2026-12-07', 0)).toEqual({ start: '2026-12-21', shown: 14 + 14, max: 14 + 28 })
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
  it('counts the free days from today to the next plan as skipped', () => {
    const plans = [longPlan()]
    expect(isSkipped(plans, '2026-12-07', '2026-12-07')).toBe(true)
    expect(isSkipped(plans, '2026-12-08', '2026-12-07')).toBe(true)
    expect(isSkipped(plans, '2026-12-06', '2026-12-07')).toBe(false)
    expect(isSkipped(plans, '2026-12-21', '2026-12-07')).toBe(false)
    expect(isSkipped(plans, '2026-12-08')).toBe(false)
  })
  it('shows the days before the next plan in its day list, from tomorrow once tonight is eaten', () => {
    const plans = [longPlan()]
    expect(leadingRows(plans, plans[0], '2026-12-07', false)).toEqual([{ date: '2026-12-07', dinner: null }, { date: '2026-12-08', dinner: null }])
    expect(leadingRows(plans, plans[0], '2026-12-07', true)).toEqual([{ date: '2026-12-08', dinner: null }])
    expect(leadingRows(plans, plans[0], '2026-12-08', true)).toEqual([])
    const later = plan('later', ['2026-12-23'])
    expect(leadingRows([...plans, later], later, '2026-12-07', false)).toEqual([])
    const a = made(plan('a', ['2026-12-17', '2026-12-18']), '2026-12-10')
    const b = made(plan('b', ['2026-12-25', '2026-12-26']), '2026-12-16')
    expect(leadingRows([a, b], b, '2026-12-19', false)).toEqual([])
    expect(leadingRows([a, b], a, '2026-12-16', false)).toEqual([{ date: '2026-12-16', dinner: null }])
  })
  it('lets a day before the next plan be picked for a new plan', () => {
    const strip = dateStrip([longPlan()], '2026-12-07', 2, '2026-12-07')
    expect(strip.map(isPickable)).toEqual([true, true])
  })
  it('makes skipped days unpickable in the strip', () => {
    const strip = dateStrip([longPlan()], '2026-12-07', 16, '2026-12-07')
    const at = (d: string) => strip.find((c) => c.date === d)!
    expect(at('2026-12-10')).toMatchObject({ taken: null, skipped: true })
    expect(isPickable(at('2026-12-10'))).toBe(false)
    expect(isPickable(at('2026-12-08'))).toBe(true)
    expect(isPickable(at('2026-12-22'))).toBe(true)
    const ready = dateStrip([plan('r', ['2026-12-07', '2026-12-09'], 'locked')], '2026-12-07', 3, '2026-12-07')
    expect(ready.map(isPickable)).toEqual([false, false, false])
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
    expect(isPickable(strip[1])).toBe(true)
    expect(isPickable(strip[4])).toBe(false)
    expect(isPickable(strip[0])).toBe(true)
  })
})

describe('planner context', () => {
  it('gives the other plans\' dinners a week either side, kept, minus replaced dates', () => {
    const other = plan('o', ['2026-12-01', '2026-12-02', '2026-12-10', '2026-12-30'])
    const ctx = contextFor([other], ['2026-12-09', '2026-12-11'], 'me', ['2026-12-10'])
    expect(ctx.map((s) => s.date)).toEqual(['2026-12-02'])
    expect(ctx.every((s) => s.kept)).toBe(true)
  })
})

describe('diet days on dates', () => {
  it('counts diet days per dinner, so a skipped date never holds one', () => {
    const dinners = longPlan().dinners.map((s) => ({ ...s, main: null }))
    const diets = planDiets(dinners, { ...DEFAULT_PLAN_SETTINGS, days: dinners.length, vegDays: 3 })
    expect(diets.size).toBe(3)
    for (const day of diets.keys()) expect(dinners.some((s) => s.day === day)).toBe(true)
  })
})

describe('past plan line', () => {
  it('counts a dinner as rated when its main dish and side are rated', () => {
    const p = plan('p', ['2026-11-21', '2026-11-22', '2026-11-23'])
    p.dinners[0].main!.rating = 4
    expect(ratedCount(p)).toEqual({ rated: 1, total: 3 })
    p.dinners[1].main!.rating = 5
    p.dinners[1].side = { ...p.dinners[1].main!, id: 'side', rating: null }
    expect(ratedCount(p)).toEqual({ rated: 1, total: 3 })
    p.dinners[1].side.rating = 3
    expect(ratedCount(p)).toEqual({ rated: 2, total: 3 })
  })

  it('counts tonight only once it is past dinner time', () => {
    const p = plan('p', ['2026-11-21', '2026-11-22', '2026-11-23'])
    p.dinners[0].main!.rating = 4
    expect(ratedSoFar(p, '2026-11-22', false)).toEqual({ rated: 1, total: 1 })
    expect(ratedSoFar(p, '2026-11-22', true)).toEqual({ rated: 1, total: 2 })
  })
})

describe('isDiscardable', () => {
  it('lets only a draft that was never saved be discarded', () => {
    expect(isDiscardable({ status: 'draft', savedOnce: false })).toBe(true)
    expect(isDiscardable({ status: 'draft' })).toBe(true)
    expect(isDiscardable({ status: 'draft', savedOnce: true })).toBe(false)
    expect(isDiscardable({ status: 'locked', savedOnce: true })).toBe(false)
  })

  it('keeps a plan saved once it has been locked, also when it is edited again', () => {
    const saved = markSaved({ status: 'locked' as const, savedOnce: false })
    expect(saved.savedOnce).toBe(true)
    expect(isDiscardable(markSaved({ ...saved, status: 'draft' as const }))).toBe(false)
    expect(markSaved({ status: 'draft' as const }).savedOnce).toBe(false)
  })
})

describe('changed days', () => {
  it('counts the evenings whose main, side or staple changed', () => {
    const before = [dinner('2026-12-14', 'a'), dinner('2026-12-15', 'b'), dinner('2026-12-16', 'c')]
    const after = [dinner('2026-12-14', 'a'), dinner('2026-12-15', 'x'), dinner('2026-12-16', 'c', { side: dish('s') })]
    expect(changedDays(before, after)).toEqual([before[1].day, before[2].day])
    expect(changedDays(before, before)).toEqual([])
  })
})
