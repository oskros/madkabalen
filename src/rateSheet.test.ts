import { describe, expect, it } from 'vitest'
import { draftKey, dropDrafts, keepDraft, rateWrite, readDraft } from './rateSheet'

describe('rateWrite', () => {
  it('writes nothing when nothing is picked on an unrated dish', () => {
    expect(rateWrite({ rating: null, comment: null }, { rating: null, comment: '' })).toBeNull()
  })

  it('saves a new rating with its cleaned comment', () => {
    expect(rateWrite({ rating: null, comment: null }, { rating: 4, comment: '  for  salt ' })).toEqual({ rating: 4, comment: 'for salt' })
    expect(rateWrite({ rating: null, comment: null }, { rating: 4, comment: ' ' })).toEqual({ rating: 4, comment: null })
  })

  it('writes nothing when rating and comment are unchanged', () => {
    expect(rateWrite({ rating: 3, comment: 'god' }, { rating: 3, comment: 'god ' })).toBeNull()
  })

  it('saves a changed comment alone', () => {
    expect(rateWrite({ rating: 3, comment: 'god' }, { rating: 3, comment: '' })).toEqual({ rating: 3, comment: null })
  })

  it('removes the rating when the stars are cleared', () => {
    expect(rateWrite({ rating: 5, comment: 'top' }, { rating: null, comment: 'top' })).toEqual({ rating: null })
  })

  it('leaves an unloaded comment alone unless one is typed', () => {
    expect(rateWrite({ rating: 2 }, { rating: 2, comment: '' })).toBeNull()
    expect(rateWrite({ rating: 2 }, { rating: 4, comment: '' })).toEqual({ rating: 4 })
    expect(rateWrite({ rating: 2 }, { rating: 2, comment: 'ny' })).toEqual({ rating: 2, comment: 'ny' })
  })
})

function memory() {
  const m = new Map<string, string>()
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

describe('rating drafts', () => {
  const key = draftKey('h1:u1', '2026-12-06', 'r1')

  it('keys a draft by household, person, dinner date and dish', () => {
    expect(key).toBe('madplan-rate-draft:h1:u1:2026-12-06:r1')
    expect(draftKey('h1:u2', '2026-12-06', 'r1')).not.toBe(key)
    expect(draftKey('h1:u1', '2026-12-07', 'r1')).not.toBe(key)
  })

  it('keeps an unsaved rating and comment and reads it back', () => {
    const s = memory()
    keepDraft(s, key, { rating: null, comment: null }, { rating: 4, comment: 'for salt' })
    expect(readDraft(s, key)).toEqual({ rating: 4, comment: 'for salt' })
  })

  it('drops the draft once it matches what is saved', () => {
    const s = memory()
    keepDraft(s, key, { rating: 3, comment: 'god' }, { rating: 4, comment: 'god' })
    keepDraft(s, key, { rating: 3, comment: 'god' }, { rating: 3, comment: 'god ' })
    expect(readDraft(s, key)).toBeNull()
    expect(s.m.size).toBe(0)
  })

  it('stores nothing for a comment without stars', () => {
    const s = memory()
    keepDraft(s, key, { rating: null, comment: null }, { rating: null, comment: 'hmm' })
    expect(s.m.size).toBe(0)
  })

  it('ignores missing or broken drafts', () => {
    const s = memory()
    expect(readDraft(s, key)).toBeNull()
    s.setItem(key, '{oops')
    expect(readDraft(s, key)).toBeNull()
    s.setItem(key, JSON.stringify({ rating: '4', comment: 'x' }))
    expect(readDraft(s, key)).toBeNull()
  })

  it('clears every draft for the dinner', () => {
    const s = memory()
    const side = draftKey('h1:u1', '2026-12-06', 'r2')
    keepDraft(s, key, { rating: null }, { rating: 5, comment: '' })
    keepDraft(s, side, { rating: null }, { rating: 2, comment: 'tør' })
    dropDrafts(s, [key, side])
    expect(s.m.size).toBe(0)
  })

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error() }, setItem: () => { throw new Error() }, removeItem: () => { throw new Error() } }
    expect(readDraft(broken, key)).toBeNull()
    expect(() => keepDraft(broken, key, { rating: null }, { rating: 3, comment: '' })).not.toThrow()
    expect(() => dropDrafts(broken, [key])).not.toThrow()
  })
})
