import { describe, expect, it } from 'vitest'
import { dinnerKcal, kcalParts, kcalText, roundKcal, withoutSide } from '../supabase/functions/_shared/kcal'

const recipes = new Map([['laks', 420], ['salat', 90], ['agurk', 30]])
const staples = new Map([['ris', 260]])
const main = { id: 'laks', needs_side: true }

describe('calorie estimate', () => {
  it('adds the planned side recipe and staple to the main', () => {
    expect(dinnerKcal({ main }, recipes, staples)).toBe(420)
    expect(dinnerKcal({ main, side: { id: 'salat' } }, recipes, staples)).toBe(510)
    expect(dinnerKcal({ main, side: { id: 'salat' }, staple: { id: 'ris' } }, recipes, staples)).toBe(770)
  })

  it('gives no number when any part served has no estimate', () => {
    expect(dinnerKcal({ main, side: { id: 'ukendt' } }, recipes, staples)).toBeNull()
    expect(dinnerKcal({ main, staple: { id: 'kartofler' } }, recipes, staples)).toBeNull()
    expect(dinnerKcal({ main: { id: 'ukendt' }, staple: { id: 'ris' } }, recipes, staples)).toBeNull()
    expect(dinnerKcal({ main: null }, recipes, staples)).toBeNull()
  })

  it('rounds to the nearest 50, never below 50', () => {
    expect(roundKcal(424)).toBe(400)
    expect(roundKcal(425)).toBe(450)
    expect(roundKcal(20)).toBe(50)
  })

  it('says uden tilbehør only for a main that needs a side and has neither side nor staple', () => {
    expect(withoutSide(main)).toBe(true)
    expect(withoutSide(main, { id: 'salat' })).toBe(false)
    expect(withoutSide(main, null, { id: 'ris' })).toBe(false)
    expect(withoutSide({ needs_side: false })).toBe(false)
    expect(withoutSide({ needs_side: true, meal_type: 'side' })).toBe(false)
  })

  it('words the estimate per person', () => {
    expect(kcalText(424, false)).toBe('ca. 400 kcal pr. person')
    expect(kcalText(424, true)).toBe('ca. 400 kcal pr. person, uden tilbehør')
    expect(kcalText(1230, false)).toBe('ca. 1.250 kcal pr. person')
    expect(kcalText(null, true)).toBeNull()
  })

  it('words every meal type per person, baking and dessert included', () => {
    expect(kcalText(240, false, 'baking')).toBe('ca. 250 kcal pr. person')
    expect(kcalText(240, false, 'dessert')).toBe('ca. 250 kcal pr. person')
    expect(kcalParts(690, true, 'main')).toEqual({ amount: 'ca. 700 kcal', per: 'pr. person', side: ', uden tilbehør' })
  })
})
