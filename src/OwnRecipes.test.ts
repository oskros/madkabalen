import { describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({}))
vi.mock('./chatPref', () => ({ useChatOff: () => false }))
import { proteinsOf } from './category'
import { asRecipe } from './OwnRecipes'
import type { OwnRecipe } from './ownRecipe'

const own = (over: Partial<OwnRecipe>): OwnRecipe => ({
  id: 'u-1', name: 'Dal', own_status: 'ready', meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 0, pre_prep_minutes: null,
  pre_prep_note: null, ingredients: [], instructions: [], updated_at: '2026-12-15T10:00:00Z', change_request: null, main_protein: null, replaces_id: null, declined_reason: null, chips: null, ...over,
})

describe('asRecipe', () => {
  it('shows the protein groups the server sends, or else main_protein', () => {
    expect(proteinsOf(asRecipe(own({ main_protein: 'pork' })))[0]).toBe('pork')
    expect(proteinsOf(asRecipe(own({ main_protein: 'pork', protein_groups: ['pork', 'poultry'] })))).toEqual(['pork', 'poultry'])
    expect(proteinsOf(asRecipe(own({ name: '' })))[0]).toBe('other')
  })
})
