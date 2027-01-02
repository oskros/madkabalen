import { describe, expect, it } from 'vitest'
import { boughtByDefault, boughtSauce, NO_SAUCES, pickSauce, sauceChoice, sauceFamilies, sauceKit, sauceOptions, type Sauce, type SauceKit, type SaucePair } from '../supabase/functions/_shared/sauces'
import type { Pairing } from '../supabase/functions/_shared/pairing'
import { dishDiet, planSummary, type Dinner, type Dish } from '../supabase/functions/chat/logic'
import { addonFollowsMain } from '../supabase/functions/_shared/addons'

const pairing = (over: Partial<Pairing> = {}): Pairing => ({
  role: 'main', role_confidence: 'sure', stivelse: 'none', groent: 'some', protein: 'full', friskhed: 'some', tyngde: 'light',
  cuisine: 'nordisk', needs_condiment: true, family_sure: true, ...over,
})
const sauce = (id: string, family: string, over: Partial<Sauce> = {}): Sauce => ({
  id, name: id, family, is_vegetarian: true, is_vegan: false, is_pescetarian: true, ...over,
})
const pair = (family: string, dish: string, over: Partial<SaucePair> = {}): SaucePair => ({
  family, dish_family: dish.startsWith('side:') ? null : dish, side_family: dish.startsWith('side:') ? dish.slice(5) : null,
  months: null, ignores_own_sauce: false, needs_gap: null, ...over,
})

const KIT: SauceKit = {
  sauces: [
    sauce('remoulade', 'remoulade'), sauce('urteremoulade', 'remoulade'), sauce('bearnaise', 'bearnaise'),
    sauce('raita', 'raita'), sauce('julesovs', 'julesovs_andesauce', { is_vegetarian: false, is_pescetarian: false }),
    sauce('pesto', 'pesto', { is_vegan: true }), sauce('rodbeder', 'relish_pickles', { is_vegan: true }),
  ],
  pairs: [
    pair('remoulade', 'fisk_paneret_pande'), pair('remoulade', 'side:pommes_frites'),
    pair('bearnaise', 'oksesteak'), pair('raita', 'indisk_karry', { ignores_own_sauce: true }),
    pair('julesovs_andesauce', 'and_vildt_fest', { months: [12] }), pair('relish_pickles', 'and_vildt_fest'),
    pair('pesto', 'side:kogte_kartofler', { needs_gap: 'friskhed' }), pair('pesto', 'side:broed'),
  ],
  staples: { kartofler: 'kogte_kartofler', broed: 'broed' },
}

const main = (dish_family: string, over: Partial<Pairing> = {}) => ({ id: `m-${dish_family}`, pairing: pairing({ dish_family, ...over }) })
const side = (side_family: string, over: Partial<Pairing> = {}) => ({ id: `s-${side_family}`, pairing: pairing({ role: 'side', side_family, ...over }) })
const dinner = (m: ReturnType<typeof main> | null, s: ReturnType<typeof side> | null = null, date = '2026-11-10', staple: string | null = null) =>
  ({ date, main: m, side: s, staple: staple ? { id: staple } : null })
const MEAT = { vegan: false, vegetarian: false, pescetarian: false }

describe('Passer med', () => {
  it('pairs a sauce with the main dish family', () => {
    expect(sauceFamilies(KIT, dinner(main('fisk_paneret_pande')))).toEqual(['remoulade'])
    expect(sauceFamilies(KIT, dinner(main('oksesteak')))).toEqual(['bearnaise'])
    expect(sauceFamilies(KIT, dinner(main('anden_ret')))).toEqual([])
  })

  it('suggests nothing when the main family is unsure', () => {
    expect(sauceFamilies(KIT, dinner(main('fisk_paneret_pande', { family_sure: false })))).toEqual([])
    expect(sauceFamilies(KIT, dinner(main('fisk_paneret_pande', { family_sure: undefined })))).toEqual([])
  })

  it('only suggests beside a main without its own sauce, unless the pair holds beside it', () => {
    expect(sauceFamilies(KIT, dinner(main('fisk_paneret_pande', { needs_condiment: false })))).toEqual([])
    expect(sauceFamilies(KIT, dinner(main('indisk_karry', { needs_condiment: false })))).toEqual(['raita'])
  })

  it('keeps a pair to its months', () => {
    expect(sauceFamilies(KIT, dinner(main('and_vildt_fest'), null, '2026-12-24'))).toEqual(['julesovs_andesauce', 'relish_pickles'])
    expect(sauceFamilies(KIT, dinner(main('and_vildt_fest'), null, '2026-11-24'))).toEqual(['relish_pickles'])
  })

  it('lets a sure side trigger a sauce when the main has no pair of its own', () => {
    expect(sauceFamilies(KIT, dinner(main('schnitzel'), side('pommes_frites')))).toEqual(['remoulade'])
    expect(sauceFamilies(KIT, dinner(main('schnitzel'), side('pommes_frites', { family_sure: false })))).toEqual([])
    expect(sauceFamilies(KIT, dinner(main('oksesteak'), side('pommes_frites')))).toEqual(['bearnaise'])
    expect(sauceFamilies(KIT, dinner(main('anden_ret'), side('pommes_frites')))).toEqual([])
  })

  it('lets a staple trigger a side pair', () => {
    expect(sauceFamilies(KIT, dinner(main('schnitzel'), null, '2026-11-10', 'broed'))).toEqual(['pesto'])
    expect(sauceFamilies(KIT, dinner(main('schnitzel'), null, '2026-11-10', 'ris'))).toEqual([])
  })

  it('waits for an evening that lacks something fresh when the pair asks for it', () => {
    const heavy = main('schnitzel', { tyngde: 'heavy', friskhed: 'none' })
    expect(sauceFamilies(KIT, dinner(heavy, null, '2026-11-10', 'kartofler'))).toEqual(['pesto'])
    expect(sauceFamilies(KIT, dinner(main('schnitzel'), null, '2026-11-10', 'kartofler'))).toEqual([])
    expect(sauceFamilies(KIT, dinner(heavy, side('groen_salat', { friskhed: 'full' }), '2026-11-10', 'kartofler'))).toEqual([])
  })

  it('picks a sauce that fits the evening diet', () => {
    const m = main('and_vildt_fest')
    const xmas = dinner(m, null, '2026-12-24')
    const ids = new Set(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-24'].map((date) => pickSauce(KIT, { ...xmas, date }, MEAT, undefined)?.id))
    expect(ids).toEqual(new Set(['julesovs', 'rodbeder']))
    expect(pickSauce(KIT, xmas, MEAT, 'vegan')?.id).toBe('rodbeder')
    expect(pickSauce(KIT, dinner(main('oksesteak')), MEAT, 'vegan')).toBeNull()
    expect(pickSauce(KIT, dinner(main('oksesteak')), { vegan: false, vegetarian: true, pescetarian: true }, undefined)?.id).toBe('bearnaise')
  })

  it('offers every fitting sauce, the pick first and the families in turn, and Byt goes round', () => {
    const xmas = dinner(main('and_vildt_fest'), null, '2026-12-24')
    const options = sauceOptions(KIT, xmas, MEAT, undefined)
    expect(options[0]).toEqual(pickSauce(KIT, xmas, MEAT, undefined))
    expect(new Set(options.map((s) => s.id))).toEqual(new Set(['julesovs', 'rodbeder']))
    const first = sauceChoice(options, null)
    expect(first.shown).toEqual(options[0])
    expect(sauceChoice(options, first.next!.id).next).toEqual(options[0])
    expect(sauceChoice(options.slice(0, 1), null).next).toBeNull()
    expect(sauceChoice([], null)).toEqual({ shown: null, next: null })
  })

  it('keeps a dinner on the same sauce and varies it between plans', () => {
    const d = dinner(main('fisk_paneret_pande'))
    expect(pickSauce(KIT, d, MEAT, undefined)).toEqual(pickSauce(KIT, d, MEAT, undefined))
    const picks = new Set(Array.from({ length: 20 }, (_, i) => pickSauce(KIT, { ...d, date: `2026-11-${String(i + 1).padStart(2, '0')}` }, MEAT, undefined)?.id))
    expect(picks).toEqual(new Set(['remoulade', 'urteremoulade']))
  })

  it('never suggests the side the dinner already has', () => {
    const only: SauceKit = { ...KIT, sauces: [sauce('remoulade', 'remoulade')] }
    expect(pickSauce(only, { ...dinner(main('fisk_paneret_pande')), side: { id: 'remoulade', pairing: null } }, MEAT, undefined)).toBeNull()
  })

  it('reads an unexpected answer as no sauces', () => {
    expect(sauceKit([])).toEqual(NO_SAUCES)
    expect(sauceKit(null)).toEqual(NO_SAUCES)
    expect(sauceKit({ condiments: [], pairs: [], staples: { kartofler: 'kogte_kartofler' } }).staples).toEqual({ kartofler: 'kogte_kartofler' })
    expect(pickSauce(NO_SAUCES, dinner(main('fisk_paneret_pande')), MEAT, undefined)).toBeNull()
  })

  it('tells Sous the sauce in the plan summary, with the same pick as the plan card', () => {
    const m = main('fisk_paneret_pande')
    const fish: Dish = { id: m.id, name: 'Stegt rødspætte', host: 'dr.dk', minutes: 30, proteins: ['rødspætte'], vegetarian: false, vegan: false, pescetarian: true, pairing: m.pairing }
    const plain: Dish = { ...fish, id: 'm-anden', name: 'Lasagne', pairing: pairing({ dish_family: 'anden_ret' }) }
    const dinners: Dinner[] = [{ date: '2026-11-10', main: fish, side: null }, { date: '2026-11-11', main: plain, side: null }]
    const sauceOf = (d: Dinner) => (d.main ? pickSauce(KIT, d, dishDiet(d.main), undefined)?.name ?? null : null)
    const lines = planSummary(dinners, dinners, undefined, sauceOf).split('\n')
    expect(lines[0]).toMatch(new RegExp(`Passer med: ${pickSauce(KIT, dinners[0], dishDiet(fish), undefined)!.name}$`))
    expect(lines[1]).not.toContain('Passer med')
  })
})

describe('a Passer med sauce bought as its family\'s product', () => {
  const jar = { ingredient: 'remoulade', name: 'remoulade', grams: 25, kcal: 75, is_vegetarian: true, is_vegan: false, is_pescetarian: true, allowed: true }
  const kit: SauceKit = { ...KIT, bought: { remoulade: jar, raita: { ...jar, ingredient: 'raita', name: 'raita', allowed: false } } }
  const VEGAN = { vegan: true, vegetarian: true, pescetarian: true }

  it('stands in for any recipe of its family, when the household and the evening can have it', () => {
    expect(boughtSauce(kit, sauce('urteremoulade', 'remoulade'), MEAT, undefined)?.name).toBe('remoulade')
    expect(boughtSauce(kit, sauce('raita', 'raita'), MEAT, undefined)).toBeNull()
    expect(boughtSauce(kit, sauce('bearnaise', 'bearnaise'), MEAT, undefined)).toBeNull()
    expect(boughtSauce(kit, sauce('remoulade', 'remoulade'), VEGAN, 'vegan')).toBeNull()
    expect(boughtSauce(sauceKit({ condiments: [], pairs: [] }), sauce('remoulade', 'remoulade'), MEAT, undefined)).toBeNull()
  })

  it('is made when the evening has time for the main and its recipe, else bought', () => {
    const quick = { active_minutes: 15, passive_minutes: 0 }
    const sauceRecipe = { active_minutes: 10, passive_minutes: 0 }
    expect(boughtByDefault(quick, sauceRecipe, jar, null)).toBe(false)
    expect(boughtByDefault(quick, sauceRecipe, jar, 30)).toBe(false)
    expect(boughtByDefault({ active_minutes: 25, passive_minutes: 0 }, sauceRecipe, jar, 30)).toBe(true)
    expect(boughtByDefault({ active_minutes: 10, passive_minutes: 30 }, { active_minutes: 10, passive_minutes: 20 }, jar, 45)).toBe(true)
    expect(boughtByDefault({ active_minutes: 25, passive_minutes: 0 }, sauceRecipe, null, 30)).toBe(false)
  })

  it('goes with the sauce when a new main takes the evening', () => {
    const before = [{ date: '2026-11-10', main: { id: 'a' }, sauceId: 'remoulade', sauceAdded: true, sauceBought: true }]
    const after = addonFollowsMain(before, [{ ...before[0], main: { id: 'b' } }])
    expect(after[0]).toMatchObject({ sauceId: null, sauceAdded: false, sauceBought: false })
  })
})
