import { describe, expect, it } from 'vitest'
import { dishesToRate, isDue, needsRating, ratingEntries, dinnerDay, HISTORY_MAX, type RatingEntry } from './ratingPrompt'
import type { Recipe, Dinner } from './types'

const at = (iso: string) => new Date(iso)
const r = (rating: number | null, id = 'x') => ({ id, name: id, rating }) as Recipe
const dinner = (date: string, main: Recipe | null, side: Recipe | null = null): Dinner => ({ day: 1, date, main, side, kept: false })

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
    expect(needsRating(dinner('2026-12-07', r(null)))).toBe(true)
    expect(needsRating(dinner('2026-12-07', r(4)))).toBe(false)
    expect(needsRating(dinner('2026-12-07', r(4), r(null)))).toBe(true)
    expect(needsRating(dinner('2026-12-07', r(null), r(3)))).toBe(true)
    expect(needsRating(dinner('2026-12-07', r(4), r(3)))).toBe(false)
    expect(needsRating(dinner('2026-12-07', null))).toBe(false)
    expect(needsRating(undefined)).toBe(false)
    expect(needsRating(dinner('2026-12-07', { ...r(null), review_deleted: true }))).toBe(false)
  })
})

describe('rating notifications', () => {
  const now = at('2026-12-08T20:00:00Z')
  const dinners = [
    dinner('2026-11-20', r(null, 'old')),
    dinner('2026-12-06', r(4, 'a'), r(null, 'b')),
    dinner('2026-12-07', r(null, 'c')),
    dinner('2026-12-05', r(5, 'd'), r(2, 'e')),
    dinner('2026-12-08', r(null, 'f')),
    dinner('2026-12-09', r(null, 'g')),
  ]
  const none = new Set<string>()
  const list = (e: RatingEntry[]) => e.map((x) => `${x.dinner.date}${x.unread ? ' new' : ''}`)
  it('lists due dinners from the last week newest first; unrated ones are new, rated ones read', () => {
    expect(list(ratingEntries(dinners, none, none, now, '18:00'))).toEqual(['2026-12-08 new', '2026-12-07 new', '2026-12-06 new', '2026-12-05'])
  })
  it('stops asking about unseen dinners after a week', () => {
    const week = [dinner('2026-12-01', r(null, 'w')), dinner('2026-11-30', r(null, 'x'))]
    expect(list(ratingEntries(week, none, none, now, '18:00'))).toEqual(['2026-12-01 new'])
  })
  it('keeps seen dinners, greyed out, for a month', () => {
    const month = [dinner('2026-11-30', r(null, 'x')), dinner('2026-11-08', r(3, 'y')), dinner('2026-11-07', r(null, 'z'))]
    const seen = new Set(['2026-11-30', '2026-11-08', '2026-11-07', '2026-12-07'])
    expect(list(ratingEntries(month, none, seen, now, '18:00'))).toEqual(['2026-11-30', '2026-11-08'])
    expect(list(ratingEntries(dinners, none, seen, now, '18:00'))).toEqual(['2026-12-08 new', '2026-12-07', '2026-12-06 new', '2026-12-05'])
  })
  it('leaves out dismissed dinners', () => {
    expect(list(ratingEntries(dinners, new Set(['2026-12-07', '2026-12-05']), none, now, '18:00'))).toEqual(['2026-12-08 new', '2026-12-06 new'])
  })
  it('keeps at most twenty', () => {
    const many = Array.from({ length: 25 }, (_, i) => dinner(new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10), r(4)))
    const seen = new Set(many.map((s) => s.date))
    const e = ratingEntries(many, none, seen, now, '18:00')
    expect(e).toHaveLength(HISTORY_MAX)
    expect([e[0].dinner.date, e.at(-1)!.dinner.date]).toEqual(['2026-12-04', '2026-11-15'])
  })
  it('waits for tonight until two hours after dinner time', () => {
    expect(ratingEntries(dinners, none, none, now, '19:30')[0].dinner.date).toBe('2026-12-07')
  })
})

describe('bell entry', () => {
  it('names the dinner by how long ago it was', () => {
    expect(dinnerDay('2026-12-08', '2026-12-08')).toBe('I aften')
    expect(dinnerDay('2026-12-07', '2026-12-08')).toBe('I går')
    expect(dinnerDay('2026-12-06', '2026-12-08')).toBe('Søn 6.')
    expect(dinnerDay('2026-12-01', '2026-12-08')).toBe('Tir 1.')
  })
})

describe('dishes to rate', () => {
  const entries: RatingEntry[] = [
    { dinner: dinner('2026-12-08', r(null, 'laks'), r(4, 'salat')), unread: true },
    { dinner: dinner('2026-12-07', r(5, 'lasagne'), r(null, 'brød')), unread: false },
    { dinner: dinner('2026-12-06', r(3, 'suppe')), unread: false },
    { dinner: dinner('2026-12-05', { ...r(null, 'tærte'), review_deleted: true }), unread: false },
  ]
  const names = (done?: Set<string>) => dishesToRate(entries, done).map((d) => [d.date, d.dishes.map((x) => `${x.recipe.id}${x.side ? ' (side)' : ''}`)])
  it('lists only the dishes nobody has rated, newest dinner first', () => {
    expect(names()).toEqual([['2026-12-08', ['laks']], ['2026-12-07', ['brød (side)']]])
  })
  it('keeps a dish rated from the open bell after the ratings reload, so it can be changed', () => {
    const rated = entries.map((e) => (e.dinner.date === '2026-12-08' ? { ...e, dinner: dinner('2026-12-08', r(4, 'laks'), r(4, 'salat')) } : e))
    const list = (keep?: Set<string>) => dishesToRate(rated, keep).map((d) => [d.date, d.dishes.map((x) => x.recipe.id)])
    expect(list(new Set(['laks']))).toEqual([['2026-12-08', ['laks']], ['2026-12-07', ['brød']]])
    expect(list()).toEqual([['2026-12-07', ['brød']]])
  })
})
