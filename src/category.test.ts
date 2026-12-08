import { describe, expect, it } from 'vitest'
import { categoryOf, dietDiffers, proteinsOf } from './category'
import type { Recipe } from './types'

function r(name: string, proteins: string[], heroes: string[] = [], veg = false): Recipe {
  return {
    id: name, name, source_url: null, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [],
    needs_side: false, is_vegetarian: veg, is_vegan: false, proteins, heroes, season_hits: [], rating: null,
  }
}

describe('categoryOf', () => {
  it('lets the fish in the title win over bacon used for flavour', () => {
    expect(categoryOf(r('Marineret filet royal af kuller på toast med spidskål, bønner og kørvel', ['bacon', 'kuller'], ['bønner', 'kuller', 'toastbrød']))).toBe('fish')
  })

  it('prefers the main ingredient when the title names no protein', () => {
    expect(categoryOf(r('Pasta carbonara', ['bacon']))).toBe('pork')
    expect(categoryOf(r('Gryderet med rodfrugter', ['bacon', 'oksekød'], ['oksekød']))).toBe('meat')
  })

  it('counts chicken wrapped in bacon as poultry', () => {
    expect(categoryOf(r('Kyllingebryst svøbt i bacon', ['kylling', 'bacon'], ['kylling']))).toBe('poultry')
  })

  it('falls back to the title when no protein was mapped', () => {
    expect(categoryOf(r('Stegt rødspætte med persillesovs', []))).toBe('fish')
    expect(categoryOf(r('Gnocchi med tomat', []))).toBe('other')
  })

  it('ignores stock and fat', () => {
    expect(categoryOf(r('Risotto med svampe', ['hønsebouillon']))).toBe('other')
  })

  it('trusts the vegetarian flag first', () => {
    expect(categoryOf(r('Linsesuppe', [], [], true))).toBe('vegetarian')
  })
})

describe('proteinsOf', () => {
  it('lists every protein, main one first', () => {
    expect(proteinsOf(r('Marineret filet royal af kuller på toast med spidskål, bønner og kørvel', ['bacon', 'kuller'], ['bønner', 'kuller', 'toastbrød']))).toEqual(['fish', 'pork'])
  })

  it('ignores stock when listing proteins', () => {
    expect(proteinsOf(r('Risotto med svampe og kylling', ['kylling', 'hønsebouillon', 'oksefond']))).toEqual(['poultry'])
  })

  it('gives vegetarian dishes a single category', () => {
    expect(proteinsOf(r('Linsesuppe', [], [], true))).toEqual(['vegetarian'])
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
