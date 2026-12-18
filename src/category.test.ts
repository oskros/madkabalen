import { describe, expect, it } from 'vitest'
import { categoryOf, dietDiffers, proteinsOf } from './category'
import type { Recipe } from './types'

function r(over: Partial<Recipe>): Recipe {
  return {
    id: 'r', name: 'Ret', source_url: null, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [],
    needs_side: false, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [], season_hits: [], rating: null, ...over,
  }
}

describe('proteinsOf', () => {
  it('shows the protein groups in the order the server sends them', () => {
    expect(proteinsOf(r({ main_protein: 'fish', protein_groups: ['fish', 'pork'] }))).toEqual(['fish', 'pork'])
    expect(proteinsOf(r({ main_protein: 'none', protein_groups: ['red_meat', 'poultry'] }))).toEqual(['meat', 'poultry'])
  })

  it('falls back to main_protein when the groups are missing', () => {
    expect(proteinsOf(r({ main_protein: 'poultry' }))).toEqual(['poultry'])
    expect(proteinsOf(r({ main_protein: 'plant' }))).toEqual(['other'])
    expect(proteinsOf(r({}))).toEqual(['other'])
  })

  it('never reads ingredient or recipe names', () => {
    expect(proteinsOf(r({ name: 'Stegt rødspætte', proteins: ['bacon'], protein_groups: [] }))).toEqual(['other'])
  })

  it('trusts the diet flags first', () => {
    expect(proteinsOf(r({ is_vegetarian: true, protein_groups: ['fish'] }))).toEqual(['vegetarian'])
    expect(categoryOf(r({ is_vegetarian: true, is_vegan: true }))).toBe('vegan')
  })
})

describe('dietDiffers', () => {
  it('is quiet when the dish matches the day rule or there is no rule', () => {
    expect(dietDiffers('veg', 'vegetarian')).toBe(false)
    expect(dietDiffers('vegan', 'vegan')).toBe(false)
    expect(dietDiffers('pesc', 'fish')).toBe(false)
    expect(dietDiffers('veg', 'vegan')).toBe(false)
    for (const c of ['pork', 'meat', 'poultry', 'fish', 'vegetarian', 'vegan', 'other'] as const) expect(dietDiffers(undefined, c)).toBe(false)
  })

  it('flags a dish whose tag is not the day rule', () => {
    expect(dietDiffers('pesc', 'vegetarian')).toBe(true)
    expect(dietDiffers('pesc', 'vegan')).toBe(true)
    expect(dietDiffers('vegan', 'vegetarian')).toBe(true)
    expect(dietDiffers('veg', 'fish')).toBe(true)
  })
})
