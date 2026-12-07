import { describe, expect, it } from 'vitest'
import { isDue, needsRating, pendingRatings, ratingTab, ratingTitle } from './ratingPrompt'
import type { Recipe, Slot } from './types'

const at = (iso: string) => new Date(iso)
const r = (rating: number | null, id = 'x') => ({ id, name: id, rating }) as Recipe
const slot = (date: string, main: Recipe | null, side: Recipe | null = null): Slot => ({ day: 1, date, main, side, locked: false })

describe('when a dinner is due', () => {
  it('is due from two hours after dinner time', () => {
    expect(isDue('2026-12-07', at('2026-12-07T18:59:00Z'), '18:00')).toBe(false)
    expect(isDue('2026-12-07', at('2026-12-07T19:00:00Z'), '18:00')).toBe(true)
  })
  it('stays due the next day', () => {
    expect(isDue('2026-12-07', at('2026-12-08T11:00:00Z'), '18:00')).toBe(true)
  })
  it('follows the household dinner time and Copenhagen summer time', () => {
    expect(isDue('2026-12-07', at('2026-12-07T19:30:00Z'), '19:00')).toBe(false)
    expect(isDue('2026-12-07', at('2026-12-07T20:00:00Z'), '19:00')).toBe(true)
    expect(isDue('2026-07-07', at('2026-07-07T18:00:00Z'), '18:00')).toBe(true)
  })
  it('handles a late dinner that comes due after midnight', () => {
    expect(isDue('2026-12-07', at('2026-12-07T22:30:00Z'), '22:00')).toBe(false)
    expect(isDue('2026-12-07', at('2026-12-07T23:00:00Z'), '22:00')).toBe(true)
  })
  it('is not due for future dinners', () => {
    expect(isDue('2026-12-09', at('2026-12-08T20:00:00Z'), '18:00')).toBe(false)
  })
})

describe('what to ask about', () => {
  it('asks until both the main and the side are rated', () => {
    expect(needsRating(slot('2026-12-07', r(null)))).toBe(true)
    expect(needsRating(slot('2026-12-07', r(4)))).toBe(false)
    expect(needsRating(slot('2026-12-07', r(4), r(null)))).toBe(true)
    expect(needsRating(slot('2026-12-07', r(null), r(3)))).toBe(true)
    expect(needsRating(slot('2026-12-07', r(4), r(3)))).toBe(false)
    expect(needsRating(slot('2026-12-07', null))).toBe(false)
    expect(needsRating(undefined)).toBe(false)
  })
})

describe('pending ratings', () => {
  const now = at('2026-12-08T20:00:00Z')
  const dinners = [
    slot('2026-11-20', r(null, 'old')),
    slot('2026-12-06', r(4, 'a'), r(null, 'b')),
    slot('2026-12-07', r(null, 'c')),
    slot('2026-12-05', r(5, 'd'), r(2, 'e')),
    slot('2026-12-08', r(null, 'f')),
    slot('2026-12-09', r(null, 'g')),
  ]
  it('lists due, unrated dinners from the last week newest first, including those from ended plans', () => {
    expect(pendingRatings(dinners, new Set(), now, '18:00').map((s) => s.date)).toEqual(['2026-12-08', '2026-12-07', '2026-12-06'])
  })
  it('keeps asking for a week, then stops', () => {
    const week = [slot('2026-12-01', r(null, 'w')), slot('2026-11-30', r(null, 'x'))]
    expect(pendingRatings(week, new Set(), now, '18:00').map((s) => s.date)).toEqual(['2026-12-01'])
  })
  it('leaves out skipped dinners', () => {
    expect(pendingRatings(dinners, new Set(['2026-12-07']), now, '18:00').map((s) => s.date)).toEqual(['2026-12-08', '2026-12-06'])
  })
  it('waits for tonight until two hours after dinner time', () => {
    expect(pendingRatings(dinners, new Set(), now, '19:30')[0].date).toBe('2026-12-07')
  })
})

describe('bell entry', () => {
  it('names the dinner by how long ago it was', () => {
    expect(ratingTitle('2026-12-08', '2026-12-08')).toBe('Bedøm aftensmaden fra i aften')
    expect(ratingTitle('2026-12-07', '2026-12-08')).toBe('Bedøm aftensmaden fra i går')
    expect(ratingTitle('2026-12-06', '2026-12-08')).toBe('Bedøm aftensmaden fra søndag')
    expect(ratingTitle('2026-12-02', '2026-12-08')).toBe('Bedøm aftensmaden fra onsdag')
  })
  it('says last week when the weekday is the same as today', () => {
    expect(ratingTitle('2026-12-01', '2026-12-08')).toBe('Bedøm aftensmaden fra sidste tirsdag')
  })
  it('opens the side when only the side is left', () => {
    expect(ratingTab(slot('2026-12-07', r(null), r(null)))).toBe('main')
    expect(ratingTab(slot('2026-12-07', r(4), r(null)))).toBe('side')
    expect(ratingTab(slot('2026-12-07', r(null)))).toBe('main')
  })
})
