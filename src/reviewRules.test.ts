import { describe, expect, it } from 'vitest'
import { averageText, boardRows, cleanComment, deleteNote, editNote, myReview, reviewDate, withinGrace, type ReviewRow } from './reviewRules'

const row = (p: Partial<ReviewRow>): ReviewRow => ({
  rating: 3, comment: null, created_at: '2026-12-01T10:00:00Z', edited_at: null, deleted: false, name: 'X', is_me: false, same_household: false, hidden: false, author: null, ...p,
})

describe('cleanComment', () => {
  it('trims and collapses whitespace', () => expect(cleanComment('  god   til\nhverdag ')).toBe('god til hverdag'))
  it('turns an empty comment into none', () => expect(cleanComment('   ')).toBeNull())
  it('cuts at 280 characters', () => expect(cleanComment('a'.repeat(300))).toHaveLength(280))
})

describe('board', () => {
  const rows = [
    row({ name: 'Mig', is_me: true, rating: 1, created_at: '2026-12-03T10:00:00Z' }),
    row({ name: 'Gammel', rating: 4, created_at: '2026-11-01T10:00:00Z' }),
    row({ name: 'Slettet', rating: null, deleted: true, created_at: '2026-12-04T10:00:00Z' }),
    row({ name: 'Ny', rating: 5, comment: 'Lækker', created_at: '2026-12-05T10:00:00Z' }),
  ]
  it('finds my live review', () => expect(myReview(rows)?.name).toBe('Mig'))
  it('has no review of mine once deleted', () => expect(myReview([row({ is_me: true, deleted: true, rating: null })])).toBeUndefined())
  it('lists everyone else and placeholders newest first, without my live review', () =>
    expect(boardRows(rows).map((r) => r.name)).toEqual(['Ny', 'Slettet', 'Gammel']))
  it('keeps my own placeholder on the board', () =>
    expect(boardRows([row({ name: 'Mig', is_me: true, deleted: true, rating: null })]).map((r) => r.name)).toEqual(['Mig']))
  it('averages live reviews including mine with a Danish decimal comma', () => expect(averageText(rows)).toBe('3,3 (3)'))
  it('has no average without live reviews', () => {
    expect(averageText([])).toBeNull()
    expect(averageText([row({ deleted: true, rating: null })])).toBeNull()
  })
})

describe('grace period', () => {
  const posted = '2026-12-07T10:00:00Z'
  it('lasts one hour from posting', () => {
    expect(withinGrace(posted, new Date('2026-12-07T10:59:00Z'))).toBe(true)
    expect(withinGrace(posted, new Date('2026-12-07T11:00:00Z'))).toBe(false)
  })
  it('warns only after the hour that an edit or delete leaves a mark', () => {
    const mine = row({ is_me: true, created_at: posted })
    expect(editNote(mine, new Date('2026-12-07T10:30:00Z'))).toBeNull()
    expect(deleteNote(mine, new Date('2026-12-07T10:30:00Z'))).toBeNull()
    expect(editNote(mine, new Date('2026-12-07T12:00:00Z'))).toBe('Vises som redigeret.')
    expect(deleteNote(mine, new Date('2026-12-07T12:00:00Z'))).toBe('Andre ser “Anmeldelse slettet”.')
  })
})

describe('reviewDate', () => {
  const now = new Date('2026-12-07T12:00:00Z')
  it('says today and yesterday in Copenhagen time', () => {
    expect(reviewDate('2026-12-06T23:30:00Z', now)).toBe('i dag')
    expect(reviewDate('2026-12-06T12:00:00Z', now)).toBe('i går')
  })
  it('shows day and month this year, and the year before that', () => {
    expect(reviewDate('2026-12-03T12:00:00Z', now)).toBe('3. dec.')
    expect(reviewDate('2026-05-20T12:00:00Z', now)).toBe('20. maj')
    expect(reviewDate('2025-12-03T12:00:00Z', now)).toBe('3. dec. 2025')
  })
})
