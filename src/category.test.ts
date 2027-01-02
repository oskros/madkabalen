import { describe, expect, it } from 'vitest'
import { addonPart, categoryOf, dietDiffers, plateProteins, proteinsOf } from './category'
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
    expect(dietDiffers('veg', ['vegetarian'])).toBe(false)
    expect(dietDiffers('vegan', ['vegan'])).toBe(false)
    expect(dietDiffers('pesc', ['fish'])).toBe(false)
    expect(dietDiffers('veg', ['vegan'])).toBe(false)
    for (const c of ['pork', 'meat', 'poultry', 'fish', 'vegetarian', 'vegan', 'other'] as const) expect(dietDiffers(undefined, [c])).toBe(false)
  })

  it('flags a dish whose tag is not the day rule', () => {
    expect(dietDiffers('pesc', ['vegetarian'])).toBe(true)
    expect(dietDiffers('pesc', ['vegan'])).toBe(true)
    expect(dietDiffers('vegan', ['vegetarian'])).toBe(true)
    expect(dietDiffers('veg', ['fish'])).toBe(true)
  })
})

describe('plateProteins', () => {
  const soup = r({ is_vegetarian: true })
  const bacon = { is_vegetarian: false, is_vegan: false, protein_groups: ['pork' as const] }
  const seeds = { is_vegetarian: true, is_vegan: true, protein_groups: [] }
  const bread = { is_vegetarian: true, is_vegan: false, protein_groups: [] }

  it('shows a vegetable soup with bacon on top as pork, and as vegetarian without it', () => {
    expect(plateProteins({ main: soup, staple: bread, topping: bacon })).toEqual(['pork'])
    expect(plateProteins({ main: soup, staple: bread, topping: seeds })).toEqual(['vegetarian'])
    expect(plateProteins({ main: soup, staple: bread })).toEqual(['vegetarian'])
  })

  it('adds the meat or fish a side brings after the main own', () => {
    const side = r({ protein_groups: ['fish'] })
    expect(plateProteins({ main: r({ main_protein: 'poultry' }), side })).toEqual(['poultry', 'fish'])
    expect(plateProteins({ main: r({ main_protein: 'poultry' }), side: r({ protein_groups: ['poultry'] }) })).toEqual(['poultry'])
    expect(plateProteins({ main: r({}), side })).toEqual(['fish'])
  })

  it('makes a vegan main with a vegetarian staple vegetarian, and ignores parts with no meat data', () => {
    expect(plateProteins({ main: r({ is_vegan: true, is_vegetarian: true }), staple: bread })).toEqual(['vegetarian'])
    expect(plateProteins({ main: r({ is_vegan: true, is_vegetarian: true }), staple: seeds })).toEqual(['vegan'])
    expect(plateProteins({ main: soup, side: r({}) })).toEqual(['vegetarian'])
  })

  it('counts an added tip by its stored flags: pork turns the plate to pork, cheese or egg keeps it vegetarian', () => {
    const pancetta = addonPart({ kind: 'pork', is_vegetarian: false, is_vegan: false })
    expect(plateProteins({ main: soup, topping: seeds, addon: pancetta })).toEqual(['pork'])
    expect(plateProteins({ main: soup, addon: addonPart({ kind: 'cheese', is_vegetarian: true, is_vegan: false }) })).toEqual(['vegetarian'])
    expect(plateProteins({ main: r({ is_vegan: true, is_vegetarian: true }), addon: addonPart({ kind: 'egg', is_vegetarian: true, is_vegan: false }) })).toEqual(['vegetarian'])
    expect(dietDiffers('veg', plateProteins({ main: soup, addon: pancetta }))).toBe(true)
  })

  it('warns on a fish day when the topping is bacon', () => {
    expect(dietDiffers('pesc', plateProteins({ main: r({ main_protein: 'fish', is_pescetarian: true }), topping: bacon }))).toBe(true)
    expect(dietDiffers('veg', plateProteins({ main: soup, topping: bacon }))).toBe(true)
    expect(dietDiffers('veg', plateProteins({ main: soup, topping: seeds }))).toBe(false)
  })
})
