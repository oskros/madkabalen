import { describe, expect, it } from 'vitest'
import { needsRating, promptDate } from './ratingPrompt'
import type { Recipe, Slot } from './types'

const at = (iso: string) => new Date(iso)

describe('when to ask for a rating', () => {
  it('asks from two hours after dinner time', () => {
    expect(promptDate(at('2026-12-07T18:59:00Z'), '18:00')).toBeNull()
    expect(promptDate(at('2026-12-07T19:00:00Z'), '18:00')).toBe('2026-12-07')
  })
  it('keeps asking about last night until noon the next day', () => {
    expect(promptDate(at('2026-12-08T07:00:00Z'), '18:00')).toBe('2026-12-07')
    expect(promptDate(at('2026-12-08T10:59:00Z'), '18:00')).toBe('2026-12-07')
    expect(promptDate(at('2026-12-08T11:00:00Z'), '18:00')).toBeNull()
  })
  it('follows the household dinner time and Copenhagen summer time', () => {
    expect(promptDate(at('2026-12-07T19:30:00Z'), '19:00')).toBeNull()
    expect(promptDate(at('2026-12-07T20:00:00Z'), '19:00')).toBe('2026-12-07')
    expect(promptDate(at('2026-07-07T18:00:00Z'), '18:00')).toBe('2026-07-07')
  })
  it('handles a late dinner whose window starts after midnight', () => {
    expect(promptDate(at('2026-12-07T22:30:00Z'), '22:00')).toBeNull()
    expect(promptDate(at('2026-12-07T23:00:00Z'), '22:00')).toBe('2026-12-07')
  })
})

describe('what to ask about', () => {
  const r = (rating: number | null) => ({ id: 'x', name: 'x', rating }) as Recipe
  const slot = (main: Recipe | null, side: Recipe | null = null): Slot => ({ day: 1, date: '2026-12-07', main, side, locked: false })
  it('asks until both the main and the side are rated', () => {
    expect(needsRating(slot(r(null)))).toBe(true)
    expect(needsRating(slot(r(4)))).toBe(false)
    expect(needsRating(slot(r(4), r(null)))).toBe(true)
    expect(needsRating(slot(r(4), r(3)))).toBe(false)
    expect(needsRating(slot(null))).toBe(false)
    expect(needsRating(undefined)).toBe(false)
  })
})
