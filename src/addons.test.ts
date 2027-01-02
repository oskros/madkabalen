import { describe, expect, it } from 'vitest'
import { addonFollowsMain, addonTips, dinnerProtein, nextTip, shownTip, whyNot, type Addon, type AddonFacts, type AddonKit } from '../supabase/functions/_shared/addons'

const addon = (id: string, kind: Addon['kind'], protein: number, over: Partial<Addon> = {}): Addon => ({
  id, ingredient: id, name: id, kind, per_person: 20, unit: 'g', protein, is_vegetarian: true, is_vegan: false, allowed: true, kcal: null, ...over,
})

const KIT: AddonKit = {
  addons: [
    addon('aeg_spejl', 'egg', 6.6, { ingredient: 'æg', per_person: 1, unit: 'stk' }),
    addon('bacon', 'pork', 8, { is_vegetarian: false, per_person: 50 }),
    addon('parmesan', 'cheese', 6.7),
    addon('feta', 'cheese', 7.1, { per_person: 40 }),
    addon('hvide_boenner', 'legume', 8.3, { ingredient: 'hvide bønner', is_vegan: true, per_person: 80 }),
    addon('graeskarkerner', 'seed', 4.6, { is_vegan: true, per_person: 15 }),
    addon('peanuts', 'nut', 6.1, { is_vegan: true, per_person: 25 }),
    addon('tofu', 'soy', 13.3, { is_vegan: true, per_person: 100 }),
  ],
  staples: { ris: 3, brod: 4.5 },
}

const facts = (id: string, protein: number | null, over: Partial<AddonFacts> = {}): AddonFacts => ({
  recipe_id: id, protein, egg_g: 0, cheese_g: 0, plant_g: 0, pork_g: 0, fish_g: 0, has_addons: [], picks: [], ...over,
})

const picks = (...ids: string[]) => ids.map((addon_id) => ({ addon_id, tip: `${addon_id} på toppen` }))
const table = (...rows: AddonFacts[]) => new Map(rows.map((r) => [r.recipe_id, r]))
const ids = (tips: { addon: Addon }[]) => tips.map((t) => t.addon.id)

describe('dinnerProtein', () => {
  it('adds the side, staple and topping to the main', () => {
    const f = table(facts('m', 9), facts('s', 2))
    expect(dinnerProtein({ main: { id: 'm' }, side: { id: 's' }, staple: { id: 'ris' } }, f, KIT)).toBe(14)
  })

  it('is unknown when the main or the side is not measured', () => {
    expect(dinnerProtein({ main: { id: 'm' } }, table(facts('m', null)), KIT)).toBeNull()
    expect(dinnerProtein({ main: { id: 'm' }, side: { id: 's' } }, table(facts('m', 14)), KIT)).toBeNull()
  })
})

describe('addonTips', () => {
  it('shows tips only on dinners up to 18 g', () => {
    const at = (g: number) => ids(addonTips({ main: { id: 'm' } }, table(facts('m', g, { picks: picks('peanuts') })), KIT, undefined))
    expect(at(3)).toEqual(['peanuts'])
    expect(at(10)).toEqual(['peanuts'])
    expect(at(18)).toEqual(['peanuts'])
    expect(at(18.1)).toEqual([])
  })

  it('keeps the AI ranking and drops what adds under 5 g', () => {
    const f = table(facts('m', 14, { picks: picks('graeskarkerner', 'peanuts', 'hvide_boenner') }))
    expect(ids(addonTips({ main: { id: 'm' } }, f, KIT, undefined))).toEqual(['peanuts', 'hvide_boenner'])
  })

  it('gives a vegan evening no animal tip, and a vegetarian evening in a meat household its meat tip', () => {
    const f = table(facts('m', 14, { picks: picks('bacon', 'feta', 'hvide_boenner') }))
    expect(ids(addonTips({ main: { id: 'm' } }, f, KIT, 'vegan'))).toEqual(['hvide_boenner'])
    expect(ids(addonTips({ main: { id: 'm' } }, f, KIT, 'veg'))).toEqual(['bacon', 'feta', 'hvide_boenner'])
  })

  it("follows the household's diet, allergies and avoided ingredients", () => {
    const kit = { ...KIT, addons: KIT.addons.map((a) => (a.id === 'bacon' ? { ...a, allowed: false } : a)) }
    const f = table(facts('m', 14, { picks: picks('bacon', 'feta') }))
    expect(ids(addonTips({ main: { id: 'm' } }, f, kit, undefined))).toEqual(['feta'])
  })
})

describe('whyNot', () => {
  const d = { main: { id: 'm' }, side: { id: 's' } }
  const by = (id: string) => KIT.addons.find((a) => a.id === id)!

  it('lets a binder egg take a fried egg, but not a dish built on eggs or an omelet', () => {
    expect(whyNot(by('aeg_spejl'), d, table(facts('m', 14, { egg_g: 15 }), facts('s', 1)), undefined)).toBeNull()
    expect(whyNot(by('aeg_spejl'), d, table(facts('m', 14, { egg_g: 55 }), facts('s', 1)), undefined)).toBe('egg is a main part')
    expect(whyNot(by('aeg_spejl'), { ...d, main: { id: 'm', dish_type: ['omelet'] } }, table(facts('m', 14), facts('s', 1)), undefined)).toBe('egg is a main part')
  })

  it('lets cheese in the side leave the main its cheese, but not cheese in the main or beside fish', () => {
    expect(whyNot(by('parmesan'), d, table(facts('m', 14), facts('s', 1, { cheese_g: 30 })), undefined)).toBeNull()
    expect(whyNot(by('parmesan'), d, table(facts('m', 14, { cheese_g: 10 }), facts('s', 1)), undefined)).toBe('cheese in the main')
    expect(whyNot(by('parmesan'), d, table(facts('m', 14, { fish_g: 80 }), facts('s', 1)), undefined)).toBe('cheese beside fish')
  })

  it('counts falafel, lentils and other plant protein as pulses carrying the dish', () => {
    expect(whyNot(by('hvide_boenner'), d, table(facts('m', 14, { plant_g: 45 }), facts('s', 1)), undefined)).toBe('pulses carry the dish')
    expect(whyNot(by('hvide_boenner'), d, table(facts('m', 14, { plant_g: 10 }), facts('s', 1)), undefined)).toBeNull()
    expect(whyNot(by('tofu'), d, table(facts('m', 14, { plant_g: 45 }), facts('s', 1)), undefined)).toBe('pulses carry the dish')
    expect(whyNot(by('tofu'), d, table(facts('m', 14), facts('s', 1)), 'vegan')).toBeNull()
  })

  it('never adds pork beside pork, fish or a bacon topping', () => {
    expect(whyNot(by('bacon'), d, table(facts('m', 14, { fish_g: 80 }), facts('s', 1)), undefined)).toBe('pork beside fish')
    expect(whyNot(by('bacon'), { main: { id: 'm' }, topping: { id: 'chorizo-top', ingredient: 'chorizo', protein_groups: ['pork'] } }, table(facts('m', 14)), undefined)).toBe('pork already in the dinner')
  })

  it('never repeats an ingredient the dinner already holds', () => {
    expect(whyNot(by('peanuts'), d, table(facts('m', 14), facts('s', 1, { has_addons: ['peanuts'] })), undefined)).toBe('already in the dinner')
  })
})

describe('rotation', () => {
  const tips = addonTips({ main: { id: 'm' } }, table(facts('m', 14, { picks: picks('peanuts', 'hvide_boenner', 'feta') })), KIT, undefined)

  it('shows the chosen pick, else the first, and Byt moves to the next round to the first', () => {
    expect(shownTip(tips, null)!.addon.id).toBe('peanuts')
    expect(shownTip(tips, 'feta')!.addon.id).toBe('feta')
    expect(shownTip(tips, 'gone')!.addon.id).toBe('peanuts')
    expect(nextTip(tips, null)!.addon.id).toBe('hvide_boenner')
    expect(nextTip(tips, 'feta')!.addon.id).toBe('peanuts')
    expect(nextTip(tips.slice(0, 1), null)).toBeNull()
  })
})

describe('addonFollowsMain', () => {
  const before = [{ date: '2026-12-22', main: { id: 'a' }, addonId: 'feta', addonAdded: true }]

  it('drops the tip when a new main takes the date and the tip stayed as it was', () => {
    expect(addonFollowsMain(before, [{ date: '2026-12-22', main: { id: 'b' }, addonId: 'feta', addonAdded: true }])[0]).toMatchObject({ addonId: null, addonAdded: false })
  })

  it('drops an added sauce with the main, as it does the tip', () => {
    const had = [{ date: '2026-12-22', main: { id: 'a' }, sauceId: 'chutney', sauceAdded: true }]
    expect(addonFollowsMain(had, [{ date: '2026-12-22', main: { id: 'b' }, sauceId: 'chutney', sauceAdded: true }])[0]).toMatchObject({ sauceId: null, sauceAdded: false })
    expect(addonFollowsMain(had, [{ date: '2026-12-22', main: { id: 'a' }, sauceId: 'chutney', sauceAdded: true }])[0]).toMatchObject({ sauceId: 'chutney', sauceAdded: true })
  })

  it('keeps a tip that moved with its dinner, and a tip on an unchanged main', () => {
    expect(addonFollowsMain(before, [{ date: '2026-12-22', main: { id: 'b' }, addonId: 'parmesan', addonAdded: true }])[0]).toMatchObject({ addonId: 'parmesan', addonAdded: true })
    expect(addonFollowsMain(before, [{ date: '2026-12-22', main: { id: 'a' }, addonId: 'feta', addonAdded: true }])[0]).toMatchObject({ addonId: 'feta', addonAdded: true })
  })
})
