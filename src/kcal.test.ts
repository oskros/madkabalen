import { describe, expect, it } from 'vitest'
import { dinnerKcal, KCAL_PER_100G, KCAL_PER_SLICE, KCAL_PER_TWO_SLICES, kcalParts, kcalText, roundKcal, withoutSide } from '../supabase/functions/_shared/kcal'

const recipes = new Map([['laks', 420], ['salat', 90], ['agurk', 30]])
const staples = new Map([['ris', 260]])
const main = { id: 'laks', needs_side: true }

describe('calorie estimate', () => {
  it('adds the planned side recipe and staple to the main', () => {
    expect(dinnerKcal({ main }, recipes, staples)).toBe(420)
    expect(dinnerKcal({ main, side: { id: 'salat' } }, recipes, staples)).toBe(510)
    expect(dinnerKcal({ main, side: { id: 'salat' }, staple: { id: 'ris' } }, recipes, staples)).toBe(770)
  })

  it('adds an added tip, and gives no number when the tip has no estimate', () => {
    expect(dinnerKcal({ main, addon: { kcal: 160 } }, recipes, staples)).toBe(580)
    expect(dinnerKcal({ main, addon: null }, recipes, staples)).toBe(420)
    expect(dinnerKcal({ main, addon: { kcal: null } }, recipes, staples)).toBeNull()
    expect(dinnerKcal({ main, sauce: { kcal: 24 } }, recipes, staples)).toBe(444)
    expect(dinnerKcal({ main, sauce: { kcal: null } }, recipes, staples)).toBeNull()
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

  it('words every meal type but baking per person', () => {
    const row = { kcal: 240, kcal_100g: 310, yield_unit: 'stk', servings_real: true }
    expect(kcalText(240, false, 'dessert', row)).toBe('ca. 250 kcal pr. person')
    expect(kcalParts(690, true, 'main')).toEqual({ amount: 'ca. 700 kcal', per: 'pr. person', side: ', uden tilbehør' })
  })

  it('words baking per piece when its yield counts pieces and the estimate divides by it, else per 100 g', () => {
    const cookies = { kcal: 83, kcal_100g: 480, yield_unit: 'stk', servings_real: true }
    expect(kcalText(83, false, 'baking', cookies)).toBe('ca. 80 kcal pr. stk.')
    expect(kcalText(null, false, 'baking', { ...cookies, kcal: null })).toBe('ca. 480 kcal pr. 100 g')
    expect(kcalText(83, false, 'baking', { ...cookies, servings_real: false })).toBe('ca. 480 kcal pr. 100 g')
    expect(kcalText(83, false, 'baking', { ...cookies, yield_unit: null })).toBe('ca. 480 kcal pr. 100 g')
    expect(kcalText(900, true, 'baking', { ...cookies, yield_unit: 'whole' })).toBe('ca. 480 kcal pr. 100 g')
    expect(kcalText(900, false, 'baking', { ...cookies, yield_unit: 'personer', kcal_100g: null })).toBeNull()
    expect(kcalText(4, false, 'baking', { ...cookies, kcal: 4 })).toBe('ca. 10 kcal pr. stk.')
  })

  it('words a whole cake per slice and a loaf per two slices when counted in portions of its kind', () => {
    const cake = { kcal: 223, kcal_100g: 371, yield_unit: 'slice', servings_real: false }
    expect(kcalParts(null, false, 'baking', cake)).toMatchObject({ per: KCAL_PER_SLICE })
    expect(kcalParts(null, false, 'baking', cake)?.amount).toContain('220')
    expect(kcalParts(null, false, 'baking', { ...cake, yield_unit: 'two_slices' })).toMatchObject({ per: KCAL_PER_TWO_SLICES })
    expect(kcalParts(null, false, 'baking', { ...cake, kcal: null })).toMatchObject({ per: KCAL_PER_100G })
  })

  it('words a recipe that makes jars per 100 g, and a drink by the glass per person', () => {
    const jar = { kcal: 900, kcal_100g: 140, yield_unit: 'glas', servings_real: true }
    expect(kcalText(900, false, 'side', jar)).toBe('ca. 140 kcal pr. 100 g')
    expect(kcalText(900, false, 'condiment', { ...jar, kcal_100g: null })).toBeNull()
    expect(kcalText(240, false, 'drink', { ...jar, kcal: 240 })).toBe('ca. 250 kcal pr. person')
  })

  it('words a recipe whose yield is a volume per 100 g, drinks too', () => {
    const lemonade = { kcal: 554, kcal_100g: 177, yield_unit: 'volume', servings_real: false }
    expect(kcalText(554, false, 'drink', lemonade)).toBe('ca. 180 kcal pr. 100 g')
    expect(kcalText(554, false, 'drink', { ...lemonade, yield_unit: null })).toBe('ca. 550 kcal pr. person')
  })

  it('words a condiment per 100 g when its source gives no number of people', () => {
    const oil = { kcal: 610, kcal_100g: 870, yield_unit: null, servings_real: false }
    expect(kcalText(610, false, 'condiment', oil)).toBe('ca. 870 kcal pr. 100 g')
    expect(kcalText(150, false, 'condiment', { ...oil, kcal: 150, servings_real: true })).toBe('ca. 150 kcal pr. person')
    expect(kcalText(150, false, 'condiment', { ...oil, kcal: 150, kcal_100g: null })).toBe('ca. 150 kcal pr. person')
    expect(kcalText(610, false, 'other', oil)).toBe('ca. 600 kcal pr. person')
  })

  it('words a side or salad per 100 g when its source gives no number of people', () => {
    const salad = { kcal: 150, kcal_100g: 140, yield_unit: null, servings_real: false }
    expect(kcalText(150, false, 'side', salad)).toBe('ca. 140 kcal pr. 100 g')
    expect(kcalText(150, false, 'side', { ...salad, servings_real: true })).toBe('ca. 150 kcal pr. person')
    expect(kcalText(150, false, 'side', { ...salad, kcal_100g: null })).toBe('ca. 150 kcal pr. person')
  })

  it('words any recipe without an estimate per serving per 100 g when it has that figure', () => {
    const oneServing = { kcal: null, kcal_100g: 230, yield_unit: null, servings_real: true }
    for (const mealType of ['main', 'dessert', 'drink', 'condiment', 'side', 'baking']) {
      expect(kcalText(null, false, mealType, oneServing)).toBe('ca. 230 kcal pr. 100 g')
    }
    expect(kcalText(null, false, 'main', { ...oneServing, kcal_100g: null })).toBeNull()
  })

  it('keeps per person for baking when only the number is known', () => {
    expect(kcalText(240, false, 'baking')).toBe('ca. 250 kcal pr. person')
  })
})
