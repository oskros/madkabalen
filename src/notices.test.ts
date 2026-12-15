import { describe, expect, it } from 'vitest'
import { ADMIN_URL, noticeReminders, type FamilyNotice } from '../supabase/functions/send-reminders/notices'
import { bundle } from '../supabase/functions/send-reminders/reminders'

const at = '2026-12-09T18:00:00Z'
const family = (what: FamilyNotice['what'], extra: Partial<FamilyNotice> = {}): FamilyNotice =>
  ({ user_id: 'u1', what, id: 'x1', name: 'Dal', ingredient: null, recipe_id: 'u-1', recipe: 'Dal', at, ...extra })

describe('noticeReminders', () => {
  it('tells the owner what was asked and by which family, linking to Admin', () => {
    const [r] = noticeReminders({ owner: [{ user_id: 'o', what: 'ingredient', id: 'q1', name: 'tahin', family: 'Larsen', at }], family: [] })
    expect(r).toMatchObject({ kind: 'owner', ref: 'ingredient/q1', title: 'Ny ingrediens ønsket', body: 'tahin · Larsen', url: ADMIN_URL })
  })

  it('tells the family the answer and opens the recipe it concerns', () => {
    const out = noticeReminders({ owner: [], family: [
      family('ingredient_resolved', { name: 'tahini', ingredient: 'tahin' }),
      family('ingredient_resolved', { id: 'x2', name: 'tahini', ingredient: 'tahin', ready: true }),
      family('ingredient_declined', { name: 'ting', recipe_id: null, recipe: null }),
      family('change_edit_done'),
      family('change_delete_done'),
      family('change_edit_declined'),
      family('copy_expired', { id: 'u-2', recipe_id: 'u-1' }),
      family('review_tagged', { id: 'o-1' }),
      family('review_declined', { id: 'o-2', note: 'Mangler mængder' }),
    ] })
    expect(out.map((r) => [r.title, r.body, r.url])).toEqual([
      ['tahin er tilføjet', 'Dal', '#opskrifter/u-1'],
      ['Dal er klar', 'tahin er tilføjet', '#opskrifter/u-1'],
      ['ting blev ikke tilføjet', undefined, '#opskrifter'],
      ['Dal kan redigeres', undefined, '#opskrifter/u-1'],
      ['Dal er slettet', undefined, '#opskrifter'],
      ['Dal er uændret', undefined, '#opskrifter/u-1'],
      ['Ny udgave af Dal er kasseret', undefined, '#opskrifter/u-1'],
      ['Dal er klar til madplanen', undefined, '#opskrifter/u-1'],
      ['Dal er ikke godkendt', 'Mangler mængder', '#opskrifter/u-1'],
    ])
    expect(out.every((r) => r.kind === 'recipe')).toBe(true)
  })

  it('bundles several owner notices into one push that lists each', () => {
    const out = bundle(noticeReminders({ owner: [
      { user_id: 'o', what: 'ingredient', id: 'q1', name: 'tahin', family: 'Larsen', at },
      { user_id: 'o', what: 'review', id: 'u-1/1', name: 'Dal', family: 'Berg', at },
    ], family: [] }))
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ title: 'Nyt i Admin', body: 'Ny ingrediens ønsket: tahin · Larsen\nOpskrift til gennemgang: Dal · Berg' })
  })
})
