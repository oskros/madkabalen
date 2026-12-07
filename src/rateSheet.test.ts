import { describe, expect, it } from 'vitest'
import { rateWrite } from './rateSheet'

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
