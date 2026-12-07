import { describe, expect, it } from 'vitest'
import { changed, draftKey, dropDraft, keepDraft, readDraft } from './reviewDraft'

describe('changed', () => {
  it('counts stars or text in an empty composer', () => {
    expect(changed(null, { rating: null, comment: ' ' })).toBe(false)
    expect(changed(null, { rating: 4, comment: '' })).toBe(true)
    expect(changed(null, { rating: null, comment: 'for salt' })).toBe(true)
  })

  it('compares an edit with the posted review, ignoring extra spaces', () => {
    const base = { rating: 3, comment: 'god' }
    expect(changed(base, { rating: 3, comment: ' god ' })).toBe(false)
    expect(changed(base, { rating: 4, comment: 'god' })).toBe(true)
    expect(changed(base, { rating: 3, comment: '' })).toBe(true)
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

describe('review drafts', () => {
  const key = draftKey('h1:u1', 'r1')

  it('keys a draft by household, person and dish', () => {
    expect(key).toBe('madplan-review-draft:h1:u1:r1')
    expect(draftKey('h1:u2', 'r1')).not.toBe(key)
    expect(draftKey('h1:u1', 'r2')).not.toBe(key)
  })

  it('keeps unsent stars and text and reads them back', () => {
    const s = memory()
    keepDraft(s, key, null, { rating: 4, comment: 'for salt' })
    expect(readDraft(s, key)).toEqual({ rating: 4, comment: 'for salt' })
  })

  it('keeps text typed before any star', () => {
    const s = memory()
    keepDraft(s, key, null, { rating: null, comment: 'hmm' })
    expect(readDraft(s, key)).toEqual({ rating: null, comment: 'hmm' })
  })

  it('drops the draft once it matches the posted review', () => {
    const s = memory()
    keepDraft(s, key, { rating: 3, comment: 'god' }, { rating: 4, comment: 'god' })
    keepDraft(s, key, { rating: 3, comment: 'god' }, { rating: 3, comment: 'god ' })
    expect(readDraft(s, key)).toBeNull()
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

  it('clears a draft', () => {
    const s = memory()
    keepDraft(s, key, null, { rating: 5, comment: '' })
    dropDraft(s, key)
    expect(s.m.size).toBe(0)
  })

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error() }, setItem: () => { throw new Error() }, removeItem: () => { throw new Error() } }
    expect(readDraft(broken, key)).toBeNull()
    expect(() => keepDraft(broken, key, null, { rating: 3, comment: '' })).not.toThrow()
    expect(() => dropDraft(broken, key)).not.toThrow()
  })
})
