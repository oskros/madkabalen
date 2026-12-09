import { describe, expect, it } from 'vitest'
import { DbError } from './errors'
import { failed, openNote, pickStars, QUICK_START, retry, saveNote, stored, syncReview, undo, type ReviewWriter } from './quickRate'

function writer(fail?: { post?: Error; edit?: Error; remove?: Error }) {
  const calls: string[] = []
  const w: ReviewWriter = {
    post: async (id, rating, comment) => {
      calls.push(`post ${id} ${rating} ${comment}`)
      if (fail?.post) throw fail.post
    },
    edit: async (id, rating, comment) => {
      calls.push(`edit ${id} ${rating} ${comment}`)
      if (fail?.edit) throw fail.edit
    },
    remove: async (id) => {
      calls.push(`remove ${id}`)
      if (fail?.remove) throw fail.remove
    },
  }
  return { w, calls }
}

describe('saving a rating from the bell', () => {
  it('posts the first tap, then edits on a second tap', async () => {
    const { w, calls } = writer()
    const first = await syncReview(w, 'laks', null, { stars: 4, note: '' })
    expect(first).toEqual({ stars: 4, note: '' })
    expect(await syncReview(w, 'laks', first, { stars: 2, note: '' })).toEqual({ stars: 2, note: '' })
    expect(calls).toEqual(['post laks 4 null', 'edit laks 2 null'])
  })
  it('keeps the note when the stars change', async () => {
    const { w, calls } = writer()
    await syncReview(w, 'laks', { stars: 4, note: 'Mere citron' }, { stars: 3, note: 'Mere citron' })
    expect(calls).toEqual(['edit laks 3 Mere citron'])
  })
  it('saves the note on the same review, trimmed', async () => {
    const { w, calls } = writer()
    expect(await syncReview(w, 'laks', { stars: 4, note: '' }, { stars: 4, note: '  Mere   citron ' })).toEqual({ stars: 4, note: 'Mere citron' })
    expect(calls).toEqual(['edit laks 4 Mere citron'])
  })
  it('edits when a review already exists elsewhere', async () => {
    const { w, calls } = writer({ post: new DbError('already reviewed', 'MP409') })
    expect(await syncReview(w, 'laks', null, { stars: 5, note: '' })).toEqual({ stars: 5, note: '' })
    expect(calls).toEqual(['post laks 5 null', 'edit laks 5 null'])
  })
  it('undo deletes the review, and does nothing when none was saved', async () => {
    const { w, calls } = writer()
    expect(await syncReview(w, 'laks', { stars: 4, note: '' }, { stars: 0, note: '' })).toBeNull()
    expect(await syncReview(w, 'laks', null, { stars: 0, note: '' })).toBeNull()
    expect(calls).toEqual(['remove laks'])
  })
  it('passes a network failure on', async () => {
    const { w } = writer({ post: new TypeError('Failed to fetch') })
    await expect(syncReview(w, 'laks', null, { stars: 3, note: '' })).rejects.toThrow('Failed to fetch')
  })
})

describe('the bell row state', () => {
  it('shows the chosen stars at once, before the save answers', () => {
    const s = pickStars(QUICK_START, 4)
    expect(s.want.stars).toBe(4)
    expect(s.status).toBe('saving')
  })
  it('stays with the rating once saved', () => {
    expect(stored(pickStars(QUICK_START, 4), { stars: 4, note: '' })).toEqual({ want: { stars: 4, note: '' }, saved: { stars: 4, note: '' }, status: 'saved', noteOpen: false })
  })
  it('changes the rating with another star', () => {
    const saved = stored(pickStars(QUICK_START, 4), { stars: 4, note: 'God' })
    const next = pickStars(saved, 2)
    expect(next.want).toEqual({ stars: 2, note: 'God' })
    expect(next.saved).toEqual({ stars: 4, note: 'God' })
  })
  it('keeps the chosen stars and the note text when saving fails, so it can be tried again', () => {
    const s = failed(saveNote(openNote(stored(pickStars(QUICK_START, 4), { stars: 4, note: '' }), true), 'Mere citron'))
    expect(s).toEqual({ want: { stars: 4, note: 'Mere citron' }, saved: { stars: 4, note: '' }, status: 'failed', noteOpen: true })
    expect(retry(s).status).toBe('saving')
    expect(retry(s).want).toEqual(s.want)
  })
  it('undo empties the stars and closes the note', () => {
    const s = undo(openNote(stored(pickStars(QUICK_START, 4), { stars: 4, note: '' }), true))
    expect(s.want.stars).toBe(0)
    expect(s.noteOpen).toBe(false)
    expect(stored(s, null)).toEqual({ ...QUICK_START, noteOpen: false })
  })
})
