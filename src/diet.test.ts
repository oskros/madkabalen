import { describe, expect, it } from 'vitest'
import { coveredBy, dietBase, dietDayKeys, FOOD_GROUPS, forDiet, isExtra, presetChoice, presetOf, presets, toggleGroup, withDiet, type FoodGroup } from './diet'
import { toggled } from './exploreFilters'
import { rulesText, sideFits } from '../supabase/functions/_shared/diet'

const all8 = ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg', 'honey'] as const

describe('household diet', () => {
  it('presets set the food groups exactly, replacing any custom choice', () => {
    expect(presetChoice('all')).toEqual([])
    expect(presetChoice('pescetarian')).toEqual(['red_meat', 'poultry', 'pork'])
    expect(presetChoice('vegetarian')).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
    expect(presetChoice('vegan')).toEqual([...all8])
  })

  it('highlights the preset whose groups equal the chosen groups, in any order, and none for a custom choice', () => {
    expect(presetOf([])).toBe('all')
    expect(presetOf(['pork', 'red_meat', 'poultry'])).toBe('pescetarian')
    expect(presetOf(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])).toBe('vegetarian')
    expect(presetOf([...all8].reverse())).toBe('vegan')
    expect(presetOf(all8.filter((g) => g !== 'honey'))).toBe('vegan')
    expect(presetOf(all8.filter((g) => g !== 'egg'))).toBeNull()
    expect(presetOf(['pork'])).toBeNull()
    expect(presetOf(['red_meat', 'poultry', 'pork', 'dairy'])).toBeNull()
  })

  it('a chip tap after a preset changes only that chip, and a vegan who eats honey stays vegan', () => {
    const veganWithHoney = toggleGroup(presetChoice('vegan'), 'honey')
    expect(veganWithHoney).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg'])
    expect(presetOf(veganWithHoney)).toBe('vegan')
    expect(dietBase(veganWithHoney)).toBe('vegan')
    expect(presetOf(toggleGroup(veganWithHoney, 'honey'))).toBe('vegan')
    expect(presetOf(toggleGroup(presetChoice('vegetarian'), 'honey'))).toBeNull()
  })

  it('Vegansk locks every animal group but honey, which it only ticks', () => {
    expect(FOOD_GROUPS.filter((g) => coveredBy('vegan', g.value)).map((g) => g.value)).toEqual(all8.filter((g) => g !== 'honey'))
    expect(coveredBy('vegetarian', 'honey')).toBe(false)
    expect(isExtra([...all8], 'vegan', 'honey')).toBe(false)
    expect(isExtra(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'honey'], 'vegetarian', 'honey')).toBe(true)
  })

  it('toggles a food group and keeps the on-screen order', () => {
    expect(toggleGroup(['pork'], 'fish')).toEqual(['fish', 'pork'])
    expect(toggleGroup(['fish', 'pork'], 'fish')).toEqual(['pork'])
    expect(toggleGroup(['egg'], 'dairy')).toEqual(['dairy', 'egg'])
  })

  it('keeps only the per-plan diet counters the food groups leave open', () => {
    expect(dietDayKeys([])).toEqual(['vegDays', 'veganDays', 'pescDays'])
    expect(dietDayKeys(presetChoice('pescetarian'))).toEqual(['vegDays', 'veganDays'])
    expect(dietDayKeys(presetChoice('vegetarian'))).toEqual(['veganDays'])
    expect(dietDayKeys(presetChoice('vegan'))).toEqual([])
    expect(dietDayKeys(all8.filter((g) => g !== 'honey'))).toEqual([])
    expect(dietDayKeys(all8.filter((g) => g !== 'egg'))).toEqual(['veganDays'])
    expect(dietDayKeys(['fish', 'shellfish'])).toEqual(['vegDays', 'veganDays'])
    expect(forDiet({ days: 5, vegDays: 2, veganDays: 1, pescDays: 1 }, presetChoice('vegetarian'))).toEqual({ days: 5, vegDays: 0, veganDays: 1, pescDays: 0 })
  })

  it('tells the chat the preset, the groups the family never eats and the avoided ingredients', () => {
    expect(rulesText([], [])).toBe('undgår: intet')
    expect(rulesText(['pork', 'poultry', 'red_meat'], ['koriander'])).toBe('kost: pescetar; spiser ikke: rødt kød, fjerkræ, svinekød; undgår: koriander')
    expect(rulesText(['honey', 'dairy'], [])).toBe('spiser ikke: mælkeprodukter, honning; undgår: intet')
    expect(rulesText([...all8], [])).toBe('kost: vegansk; spiser ikke: fisk, skaldyr, rødt kød, fjerkræ, svinekød, mælkeprodukter, æg, honning; undgår: intet')
    expect(rulesText(all8.filter((g) => g !== 'honey'), [])).toBe('kost: vegansk; spiser ikke: fisk, skaldyr, rødt kød, fjerkræ, svinekød, mælkeprodukter, æg; undgår: intet')
  })
})

describe('ingredient search selection', () => {
  it('adds up to the limit and removes again', () => {
    expect(toggled(['løg'], 'gulerod', 2)).toEqual(['løg', 'gulerod'])
    expect(toggled(['løg', 'gulerod'], 'porre', 2)).toEqual(['løg', 'gulerod'])
    expect(toggled(['løg', 'gulerod'], 'løg', 2)).toEqual(['gulerod'])
  })
})

describe('sideFits', () => {
  const d = (vegetarian: boolean, vegan = false, pescetarian = false) => ({ vegetarian, vegan, pescetarian })
  it('follows the day diet and never puts meat next to a vegetarian main', () => {
    expect(sideFits(d(true), d(false), undefined)).toBe(false)
    expect(sideFits(d(false), d(false), undefined)).toBe(true)
    expect(sideFits(d(true, true), d(true), 'vegan')).toBe(false)
    expect(sideFits(d(true, true), d(true, true), 'vegan')).toBe(true)
    expect(sideFits(d(false, false, true), d(false), 'pesc')).toBe(false)
    expect(sideFits(d(false, false, true), d(false, false, true), 'pesc')).toBe(true)
  })
})

describe('diet labels', () => {
  it('names presets and food groups as on screen', () => {
    expect(presets.map((p) => p.label)).toEqual(['Alt', 'Pescetar', 'Vegetar', 'Vegansk'])
    expect(FOOD_GROUPS.map((g) => g.label)).toEqual(['Fisk', 'Skaldyr', 'Rødt kød', 'Fjerkræ', 'Svinekød', 'Mælkeprodukter', 'Æg', 'Honning'])
  })
})

describe('diet with extras', () => {
  it('reads the strictest diet the groups cover, the rest as extras', () => {
    expect(dietBase([])).toBe('all')
    expect(dietBase(['pork'])).toBe('all')
    expect(dietBase(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'egg'])).toBe('vegetarian')
    expect(dietBase(all8.filter((g) => g !== 'honey'))).toBe('vegan')
    expect(dietBase(all8.filter((g) => g !== 'egg'))).toBe('vegetarian')
    expect(dietBase([...all8])).toBe('vegan')
  })

  it('switching diet keeps the extras the new diet does not cover', () => {
    const vegEgg = ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'egg'] as FoodGroup[]
    expect(withDiet(vegEgg, 'pescetarian')).toEqual(['red_meat', 'poultry', 'pork', 'egg'])
    expect(withDiet(vegEgg, 'all')).toEqual(['egg'])
    expect(withDiet(['pork'], 'vegetarian')).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
    expect(withDiet([...all8], 'vegetarian')).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
    expect(withDiet(all8.filter((g) => g !== 'honey'), 'vegetarian')).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
    expect(withDiet(['pork'], 'vegan')).toEqual([...all8])
    expect(withDiet(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'honey'], 'pescetarian')).toEqual(['red_meat', 'poultry', 'pork', 'honey'])
  })
})
