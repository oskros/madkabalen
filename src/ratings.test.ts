import { describe, expect, it } from 'vitest'
import { averageText, cleanComment, othersOf, shownOthers, type RatingRow } from './ratings'

const row = (p: Partial<RatingRow>): RatingRow => ({ rating: 3, comment: null, updated_at: '2026-12-01T10:00:00Z', name: 'X', is_me: false, same_household: false, ...p })

describe('cleanComment', () => {
  it('trims and collapses whitespace', () => expect(cleanComment('  god   til\nhverdag ')).toBe('god til hverdag'))
  it('turns an empty comment into none', () => expect(cleanComment('   ')).toBeNull())
  it('cuts at 280 characters', () => expect(cleanComment('a'.repeat(300))).toHaveLength(280))
})

describe('others', () => {
  const rows = [
    row({ name: 'Mig', is_me: true, rating: 1 }),
    row({ name: 'Ude ny', rating: 5, comment: 'Lækker', updated_at: '2026-12-05T10:00:00Z' }),
    row({ name: 'Ude uden', rating: 2 }),
    row({ name: 'Hjemme gammel', same_household: true, rating: 4, updated_at: '2026-11-01T10:00:00Z' }),
    row({ name: 'Ude gammel', rating: 4, comment: 'Ok', updated_at: '2026-12-02T10:00:00Z' }),
  ]
  it('leaves me out and puts my household first, newest first', () =>
    expect(othersOf(rows).map((r) => r.name)).toEqual(['Hjemme gammel', 'Ude ny', 'Ude gammel', 'Ude uden']))
  it('averages everyone else with a Danish decimal comma', () => expect(averageText(othersOf(rows))).toBe('3,8 (4)'))
  it('has no average without ratings', () => expect(averageText([])).toBeNull())
  it('lists my household and anyone who wrote a comment', () =>
    expect(shownOthers(rows).map((r) => r.name)).toEqual(['Hjemme gammel', 'Ude ny', 'Ude gammel']))
})
