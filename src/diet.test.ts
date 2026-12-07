import { describe, expect, it } from 'vitest'
import { dietDayKeys, forDiet, impliedGroups, toggleGroup } from './diet'
import { toggled } from './exploreFilters'
import { rulesText } from '../supabase/functions/chat/diet'

describe('household diet', () => {
  it('pescetarians skip all meat, vegetarians and vegans also fish and shellfish', () => {
    expect(impliedGroups('all')).toEqual([])
    expect(impliedGroups('pescetarian')).toEqual(['red_meat', 'poultry', 'pork'])
    expect(impliedGroups('vegetarian')).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
    expect(impliedGroups('vegan')).toEqual(impliedGroups('vegetarian'))
  })

  it('keeps only the per-plan diet counters the household diet leaves open', () => {
    expect(dietDayKeys('all')).toEqual(['vegDays', 'veganDays', 'pescDays'])
    expect(dietDayKeys('pescetarian')).toEqual(['vegDays', 'veganDays'])
    expect(dietDayKeys('vegetarian')).toEqual(['veganDays'])
    expect(dietDayKeys('vegan')).toEqual([])
    expect(forDiet({ days: 5, vegDays: 2, veganDays: 1, pescDays: 1 }, 'vegetarian')).toEqual({ days: 5, vegDays: 0, veganDays: 1, pescDays: 0 })
  })

  it('toggles a food group and keeps the on-screen order', () => {
    expect(toggleGroup(['pork'], 'fish')).toEqual(['fish', 'pork'])
    expect(toggleGroup(['fish', 'pork'], 'fish')).toEqual(['pork'])
  })

  it('tells the chat the diet and the extra groups and ingredients, not what the diet already covers', () => {
    expect(rulesText('all', [], [])).toBe('undgår: intet')
    expect(rulesText('pescetarian', ['pork', 'shellfish'], ['koriander'])).toBe('kost: pescetar, kun vegetar, fisk og skaldyr; undgår: skaldyr, koriander')
    expect(rulesText('vegan', ['fish'], [])).toBe('kost: vegansk; undgår: intet')
  })
})

describe('ingredient search selection', () => {
  it('adds up to the limit and removes again', () => {
    expect(toggled(['løg'], 'gulerod', 2)).toEqual(['løg', 'gulerod'])
    expect(toggled(['løg', 'gulerod'], 'porre', 2)).toEqual(['løg', 'gulerod'])
    expect(toggled(['løg', 'gulerod'], 'løg', 2)).toEqual(['gulerod'])
  })
})
