import { describe, expect, it } from 'vitest'
import { emptyDinners, fillPlan, pickPlate, recheckStaples, reshufflePart, swapStaple } from './planner'
import { buildList } from './grocery'
import { stapleAmount } from './staples'
import { planSummary, plateMain } from '../supabase/functions/chat/logic'
import { fallbackStaple, nextStaple, sidePreference, sourceStaple, stapleCycle, stapleLabel, withStaple, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import type { Pairing, ServedTip } from '../supabase/functions/_shared/pairing'
import type { Dinner, PlanSettings, Pools, Recipe } from './types'
import { fromDayNo } from './dates'
import { line } from './testFixtures'

const staple = (id: string, over: Partial<Staple> = {}): Staple => ({
  id, name: id, kind: 'ris', starch_kind: 'rice', ingredient: id, per_person: 70, unit: 'g', note: 'Kog efter posen.', sort: 0,
  alternatives: [], is_vegetarian: true, is_vegan: true, allowed: true, ...over,
})

const STAPLES: Staple[] = [
  staple('ris'),
  staple('jasminris'),
  staple('basmatiris'),
  staple('kartofler', { kind: 'kartofler', starch_kind: 'potato', ingredient: 'kartoffel', per_person: 225 }),
  staple('ovnkartofler', { kind: 'kartofler', starch_kind: 'potato', ingredient: 'kartoffel', per_person: 225 }),
  staple('pasta', { kind: 'pasta', starch_kind: 'pasta', per_person: 80, alternatives: ['glutenfri-pasta'] }),
  staple('glutenfri-pasta', { kind: 'pasta', starch_kind: 'pasta', per_person: 80 }),
  staple('couscous', { kind: 'couscous', starch_kind: 'grain', alternatives: ['quinoa'] }),
  staple('quinoa', { kind: 'quinoa', starch_kind: 'grain' }),
  staple('broed', { name: 'brød', kind: 'brød', starch_kind: 'bread', ingredient: 'brød', per_person: 100, alternatives: ['glutenfri-broed'] }),
  staple('groft-broed', { name: 'groft brød', kind: 'brød', starch_kind: 'bread', ingredient: 'groft brød', per_person: 100, alternatives: ['glutenfri-broed'] }),
  staple('glutenfri-broed', { name: 'glutenfrit brød', kind: 'brød', starch_kind: 'bread', per_person: 100, is_vegan: false }),
  staple('naan', { kind: 'brød', starch_kind: 'bread', per_person: 1, unit: 'stk', is_vegan: false, alternatives: ['basmatiris'] }),
]

const rank = (cuisine: string, ids: string[], soup = false) => ids.map((staple_id, i) => ({ cuisine, staple_id, rank: i + 1, soup }))
const RANKS = [
  ...rank('nordisk', ['kartofler', 'ovnkartofler', 'ris', 'pasta']), ...rank('nordisk', ['groft-broed', 'broed'], true),
  ...rank('mellemoestlig', ['couscous', 'basmatiris']), ...rank('mellemoestlig', ['broed'], true),
  ...rank('indisk', ['basmatiris', 'naan']), ...rank('indisk', ['naan'], true),
  ...rank('asiatisk', ['jasminris']),
]

/** The household's rules: these staples are ruled out. */
const kit = (out: string[] = []): StapleKit => ({ staples: STAPLES.map((s) => ({ ...s, allowed: !out.includes(s.id) })), ranks: RANKS })
const GLUTEN = ['pasta', 'couscous', 'broed', 'groft-broed', 'naan']

const pairing = (over: Partial<Pairing> = {}): Pairing => ({
  role: 'main', role_confidence: 'sure', tyngde: 'light', cuisine: 'nordisk', needs_condiment: false,
  stivelse: 'full', groent: 'full', protein: 'full', friskhed: 'full', starch_kind: 'none', ...over,
})

let n = 0
const recipe = (p: Partial<Recipe> & { pairing: Pairing }): Recipe => {
  n++
  return {
    id: p.id ?? `r${n}`, name: p.name ?? `Ret ${n}`, source_url: null, active_minutes: 20, passive_minutes: null, tags: [], dish_type: [],
    needs_side: false, is_vegetarian: true, is_vegan: true, proteins: [], heroes: [`h${n}`], season_hits: [], rating: null, ...p,
  }
}
const main = (p: Partial<Pairing>, tips: ServedTip[] = [], over: Partial<Recipe> = {}) =>
  recipe({ ...over, pairing: pairing({ ...p, served_with: tips }) })
const side = (id: string, p: Partial<Pairing>) =>
  recipe({ id, pairing: pairing({ role: 'side', stivelse: 'none', groent: 'none', protein: 'none', friskhed: 'none', ...p }) })

const SETTINGS: PlanSettings = { days: 1, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] }

const potSalad = side('kartoffelsalat', { stivelse: 'full', starch_kind: 'potato', friskhed: 'some' })
const cucumber = side('agurkesalat', { friskhed: 'full' })
const greens = side('broccoli', { groent: 'full' })
const potGreens = side('roesti-med-groent', { stivelse: 'full', starch_kind: 'potato', groent: 'full' })
const plainPotato = side('hasselback', { stivelse: 'full', starch_kind: 'potato' })
const SIDES = [plainPotato, cucumber, greens, potSalad]

const pools = (sides: Recipe[] = SIDES, out: string[] = []): Pools => ({ mains: [], veg: [], sides, staples: kit(out) })
const plate = (m: Recipe, opts: { sides?: Recipe[]; out?: string[]; asked?: boolean; diet?: 'vegan' | 'veg'; dinners?: Dinner[] } = {}) =>
  pickPlate(pools(opts.sides, opts.out), 1, opts.dinners ?? [], m, new Set(), opts.diet, undefined, opts.asked)
const ids = (p: { staple: Staple | null; side: Recipe | null }) => ({ staple: p.staple?.id ?? null, side: p.side?.id ?? null })

describe('pick order', () => {
  it('gives a main that lacks nothing neither staple nor side, whatever its source suggests', () => {
    const m = main({}, [{ name: 'brød', kind: 'brød', staple: 'broed' }])
    expect(ids(plate(m))).toEqual({ staple: null, side: null })
  })

  it('takes the source staple for a missing starch before the cuisine ranking', () => {
    const m = main({ stivelse: 'none' }, [{ name: 'jasminris', kind: 'ris', staple: 'jasminris' }])
    expect(ids(plate(m))).toEqual({ staple: 'jasminris', side: null })
  })

  it('falls back to the cuisine ranking when the source names no staple', () => {
    expect(ids(plate(main({ stivelse: 'none' })))).toEqual({ staple: 'kartofler', side: null })
  })

  it('picks the side recipe that matches the source salad for a missing friskhed', () => {
    const m = main({ tyngde: 'heavy', friskhed: 'none' }, [{ name: 'agurkesalat', kind: 'salat', staple: null, sides: ['agurkesalat'] }])
    const crisp = side('grøn-salat', { friskhed: 'full' })
    expect(ids(plate(m, { sides: [crisp, cucumber] }))).toEqual({ staple: null, side: 'agurkesalat' })
  })

  it('steers a source starch salad to a matching recipe instead of a staple', () => {
    const m = main({ stivelse: 'none' }, [{ name: 'kartoffelsalat', kind: 'kartofler', staple: null, sides: ['kartoffelsalat'] }])
    expect(ids(plate(m))).toEqual({ staple: null, side: 'kartoffelsalat' })
  })

  it('serves the source staple and the source salad together when both fill a gap', () => {
    const m = main({ stivelse: 'none', tyngde: 'heavy', friskhed: 'none' }, [
      { name: 'ris', kind: 'ris', staple: 'ris' }, { name: 'agurkesalat', kind: 'salat', staple: null, sides: ['agurkesalat'] },
    ])
    expect(ids(plate(m))).toEqual({ staple: 'ris', side: 'agurkesalat' })
  })

  it('prefers one side recipe that brings the starch and another must-have over staple plus recipe', () => {
    const m = main({ stivelse: 'none', groent: 'none' })
    expect(ids(plate(m, { sides: [...SIDES, potGreens] }))).toEqual({ staple: null, side: 'roesti-med-groent' })
  })

  it('adds the cuisine staple and a side recipe for what the staple leaves open', () => {
    const m = main({ stivelse: 'none', groent: 'none' })
    expect(ids(plate(m))).toEqual({ staple: 'kartofler', side: 'broccoli' })
  })

  it('serves at most one staple, even when the source names two', () => {
    const m = main({ stivelse: 'none' }, [{ name: 'ris', kind: 'ris', staple: 'ris' }, { name: 'naan', kind: 'brød', staple: 'naan' }])
    expect(plate(m).staple?.id).toBe('ris')
  })

  it('follows the source tips on a complete main when the family asks for a side, with a side recipe as well', () => {
    const m = main({}, [{ name: 'groft brød', kind: 'brød', staple: 'groft-broed' }])
    const p = plate(m, { asked: true })
    expect(p.staple?.id).toBe('groft-broed')
    expect(p.side).not.toBeNull()
  })

  it('varies the cuisine staple from the evening before', () => {
    const before: Dinner = { day: 0, date: fromDayNo(0), main: null, side: null, staple: STAPLES[3], kept: true }
    expect(plate(main({ stivelse: 'none' }), { dinners: [before] }).staple?.id).toBe('ovnkartofler')
  })

  it('plans staples through a whole week', () => {
    const mains = [main({ stivelse: 'none' }), main({ stivelse: 'none', cuisine: 'asiatisk' })]
    const week = fillPlan(emptyDinners(2), { mains, veg: [], sides: SIDES, staples: kit() }, { ...SETTINGS, days: 2 })
    expect(week.map((d) => d.staple?.id).sort()).toEqual(['jasminris', 'kartofler'])
  })
})

describe('gaps with a staple on the plate', () => {
  it('counts the staple as the starch, so no starchy side recipe goes on top', () => {
    const m = main({ stivelse: 'none', tyngde: 'heavy', friskhed: 'none' })
    const p = plate(m, { sides: [plainPotato, potSalad, cucumber] })
    expect(ids(p)).toEqual({ staple: 'kartofler', side: 'agurkesalat' })
  })

  it('reads the main as full of starch once the staple is there', () => {
    expect(withStaple(pairing({ stivelse: 'none' }), STAPLES[0])).toMatchObject({ stivelse: 'full', starch_kind: 'rice' })
    expect(withStaple(pairing({ stivelse: 'none' }), null).stivelse).toBe('none')
  })

  it('lets Sous judge sides against the main with its staple', () => {
    const m = main({ stivelse: 'none' })
    const dish = { id: m.id, name: m.name, host: null, minutes: 20, proteins: [], vegetarian: true, vegan: true, pairing: m.pairing }
    expect(plateMain({ main: dish, staple: STAPLES[0] })?.pairing?.stivelse).toBe('full')
    expect(plateMain({ main: dish, staple: null })?.pairing?.stivelse).toBe('none')
  })
})

describe('Byt', () => {
  const m = main({ stivelse: 'none' }, [{ name: 'ris', kind: 'ris', staple: 'ris' }])
  const dinners = (s: Staple | null, sideRecipe: Recipe | null = null): Dinner[] => [{ day: 1, date: fromDayNo(1), main: m, side: sideRecipe, staple: s, kept: false }]

  it('cycles the staple through the source, then the cuisine ranking, then back to the source', () => {
    expect(stapleCycle(m, kit(), undefined).map((s) => s.id)).toEqual(['ris', 'kartofler', 'ovnkartofler', 'pasta'])
    let d = dinners(STAPLES[0])
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      d = swapStaple(d, 1, pools(), SETTINGS)
      seen.push(d[0].staple!.id)
    }
    expect(seen).toEqual(['kartofler', 'ovnkartofler', 'pasta', 'ris'])
  })

  it('leaves the plan as it is when no other staple fits', () => {
    const soup = main({ soup: true, stivelse: 'none', cuisine: 'indisk' })
    const d: Dinner[] = [{ day: 1, date: fromDayNo(1), main: soup, side: null, staple: STAPLES.find((s) => s.id === 'naan')!, kept: false }]
    expect(swapStaple(d, 1, pools(), SETTINGS)).toBe(d)
    expect(nextStaple(soup, 'naan', kit(), undefined)).toBeNull()
  })

  it('swaps the side recipe on its own and never to a starchy one while a staple is on the plate', () => {
    const d = dinners(STAPLES[0], cucumber)
    const next = reshufflePart(d, 1, 'side', pools([cucumber, plainPotato, potSalad, greens]), SETTINGS, new Set())
    expect(next[0].staple?.id).toBe('ris')
    expect(next[0].side?.id).toBe('broccoli')
  })

  it('fills an empty evening with the full plate when Tilbehør is added', () => {
    const next = reshufflePart(dinners(null), 1, 'side', pools(), SETTINGS, new Set())
    expect(next[0].staple?.id).toBe('ris')
  })
})

describe('diet fallbacks', () => {
  it('serves the gluten-free bread where the source serves bread', () => {
    const m = main({ stivelse: 'none' }, [{ name: 'groft brød', kind: 'brød', staple: 'groft-broed' }])
    expect(sourceStaple(m, kit(GLUTEN), undefined)?.id).toBe('glutenfri-broed')
    expect(stapleLabel(m, STAPLES.find((s) => s.id === 'glutenfri-broed')!)).toBe('glutenfrit brød')
  })

  it('serves quinoa where couscous holds gluten', () => {
    expect(fallbackStaple(main({ stivelse: 'none', cuisine: 'mellemoestlig' }), kit(GLUTEN), undefined)?.id).toBe('quinoa')
  })

  it('gives a household that avoids potatoes a starchy side recipe, not rice', () => {
    const p = plate(main({ stivelse: 'none' }), { out: ['kartofler', 'ovnkartofler'], sides: [plainPotato, side('perlebyg', { stivelse: 'full', starch_kind: 'grain' }), cucumber] })
    expect(p.staple).toBeNull()
    expect(p.side?.pairing?.stivelse).toBe('full')
  })

  it('keeps naan off a vegan evening and serves its stand-in', () => {
    const m = main({ stivelse: 'none', cuisine: 'indisk' }, [{ name: 'naan', kind: 'brød', staple: 'naan' }])
    expect(plate(m, { diet: 'vegan' }).staple?.id).toBe('basmatiris')
    expect(plate(m).staple?.id).toBe('naan')
  })
})

describe('a change to the household rules', () => {
  const at = (day: number, m: Recipe, s: Staple | null, sideRecipe: Recipe | null = null): Dinner => ({ day, date: fromDayNo(day), main: m, side: sideRecipe, staple: s, kept: false })
  const byId = (id: string) => STAPLES.find((s) => s.id === id)!
  const today = fromDayNo(2)

  it('swaps a staple the family can no longer eat for its stand-in', () => {
    const d = [at(3, main({ stivelse: 'none' }), byId('groft-broed'))]
    const { dinners, replate } = recheckStaples(d, kit(GLUTEN), SETTINGS, today)
    expect(dinners[0].staple?.id).toBe('glutenfri-broed')
    expect(replate).toEqual([])
  })

  it('drops a staple with no stand-in and asks for a new plate when the starch is missing', () => {
    const d = [at(3, main({ stivelse: 'none' }), byId('kartofler'), cucumber), at(4, main({ stivelse: 'none' }), byId('kartofler'), potSalad)]
    const { dinners, replate } = recheckStaples(d, kit(['kartofler']), SETTINGS, today)
    expect(dinners.map((s) => s.staple)).toEqual([null, null])
    expect(replate).toEqual([3])
  })

  it('leaves past evenings and staples that still fit as they are', () => {
    const d = [at(1, main({ stivelse: 'none' }), byId('kartofler')), at(3, main({ stivelse: 'none' }), byId('ris'))]
    const result = recheckStaples(d, kit(['kartofler']), SETTINGS, today)
    expect(result.dinners).toBe(d)
  })
})

describe('soups', () => {
  it('gives a soup that lacks starch bread from the soup ranking', () => {
    expect(ids(plate(main({ soup: true, stivelse: 'none' }), { sides: SIDES }))).toEqual({ staple: 'groft-broed', side: null })
  })

  it('leaves a full-starch soup plain unless the family asks for a side', () => {
    const soup = main({ soup: true })
    expect(ids(plate(soup))).toEqual({ staple: null, side: null })
    expect(ids(plate(soup, { asked: true }))).toEqual({ staple: 'groft-broed', side: null })
  })

  it('never puts bread with an Asian soup', () => {
    const ramen = main({ soup: true, cuisine: 'asiatisk' })
    expect(plate(ramen, { asked: true }).staple).toBeNull()
    expect(plate(main({ soup: true, stivelse: 'none', cuisine: 'asiatisk' })).staple?.starch_kind).not.toBe('bread')
  })

  it('gives an Asian soup without starch the cuisine staple, also on a vegan day', () => {
    const kokosLime = main(
      { soup: true, stivelse: 'none', groent: 'none', protein: 'none', friskhed: 'some', cuisine: 'asiatisk', role_confidence: 'unsure' },
      [],
      { id: 'kokos-lime-suppe', is_vegan: true },
    )
    const tomKha = main({ soup: true, stivelse: 'none', groent: 'some', protein: 'full', friskhed: 'some', cuisine: 'asiatisk' }, [], { is_vegan: false, is_vegetarian: false })
    expect(ids(plate(kokosLime, { diet: 'vegan' }))).toEqual({ staple: 'jasminris', side: null })
    expect(ids(plate(tomKha))).toEqual({ staple: 'jasminris', side: null })
  })

  it('offers an Asian soup the cuisine staples on Byt', () => {
    const soup = main({ soup: true, stivelse: 'none', cuisine: 'asiatisk' })
    expect(stapleCycle(soup, kit(), undefined).map((s) => s.id)).toEqual(['jasminris'])
  })
})

describe('source preference', () => {
  const m = main({}, [{ name: 'tomatsalat', kind: 'salat', staple: null, sides: ['tomatsalat'] }, { name: 'dampet broccoli', kind: 'grøntsager', staple: null }])
  it('ranks a listed side over one of the tip kind, and that over the rest', () => {
    expect(sidePreference(m, side('tomatsalat', { friskhed: 'full' }))).toBe(2)
    expect(sidePreference(m, greens)).toBe(1)
    expect(sidePreference(m, cucumber)).toBe(1)
    expect(sidePreference(m, plainPotato)).toBe(0)
  })
})

describe('staples on the shopping list', () => {
  it('lists the staple per portion under its own name, as a line of the dinner it is for', () => {
    const items = buildList([
      line('m1', 0, '400 g kyllingebryst', { name: 'kyllingebryst', category: 'meat', recipe_servings: '4' }),
      line('m1', 1000, '100 g groft brød', { name: 'groft brød', category: 'bread', parsed_item: 'groft brød', parsed_quantity: 100, parsed_unit: 'g', quantity_basis: 'per_serving', recipe_servings: '4', list_name: 'groft brød', staple: true }),
    ], 3, new Map([['m1', 4]]), 3)
    const bread = items.find((i) => i.key === 'groft brød')!
    expect(bread.name).toBe('groft brød')
    expect(bread.amounts).toEqual([{ qty: 300, unit: 'g' }])
    expect(bread.days).toEqual([4])
    expect(items.find((i) => i.key === 'kyllingebryst')!.amounts).toEqual([{ qty: 300, unit: 'g' }])
  })

  it('buys a naan for everyone at the table', () => {
    const items = buildList([
      line('m1', 1000, '1 stk naan', { name: 'naan', category: 'bread', parsed_item: 'naan', parsed_quantity: 1, parsed_unit: 'stk', quantity_basis: 'per_serving', recipe_servings: '4', staple: true }),
    ], 2.5, new Map([['m1', 1]]), 3)
    expect(items[0].amounts).toEqual([{ qty: 3, unit: 'stk' }])
  })

  it('shows the amount for the household on the staple sheet', () => {
    expect(stapleAmount(STAPLES[0], 3.5, 4)).toBe('250 g')
    expect(stapleAmount(STAPLES[3], 5, 5)).toBe('1¼ kg')
    expect(stapleAmount(STAPLES.find((s) => s.id === 'naan')!, 2.5, 3)).toBe('3 stk')
  })
})

describe('Sous plan summary', () => {
  it('names the staple, the side and what the dish makes itself', () => {
    const m = main({}, [{ name: 'jasminris', kind: 'ris', staple: 'jasminris' }])
    const dish = { id: m.id, name: 'Torsk med gul karry', host: 'dr.dk', minutes: 35, proteins: ['torsk'], vegetarian: false, vegan: false, pairing: { ...m.pairing!, included_sides: ['agurkesalat'] } }
    const text = planSummary([{ date: '2099-01-02', main: dish, side: null, staple: STAPLES[1] }], [{ date: '2099-01-02', main: dish, side: null }])
    expect(text).toContain('Torsk med gul karry')
    expect(text).toContain('| Med agurkesalat | Tilbehør: jasminris (basisvare)')
  })
})

describe('soup toppings', () => {
  const BACON = staple('bacon', { name: 'sprøde baconterninger', kind: 'topping', starch_kind: null, ingredient: 'bacon', per_person: 25, alternatives: ['graeskarkerner'], is_vegetarian: false, is_vegan: false })
  const SEEDS = staple('graeskarkerner', { name: 'ristede græskarkerner', kind: 'topping', starch_kind: null, ingredient: 'græskarkerner', per_person: 10 })
  const TOPPINGS = [
    { cuisine: 'nordisk', staple_id: 'bacon', rank: 1 }, { cuisine: 'nordisk', staple_id: 'graeskarkerner', rank: 2 },
    { cuisine: 'asiatisk', staple_id: 'graeskarkerner', rank: 1 },
  ]
  const toppingKit = (out: string[] = []): StapleKit => ({ staples: [...STAPLES, BACON, SEEDS].map((s) => ({ ...s, allowed: !out.includes(s.id) })), ranks: RANKS, toppings: TOPPINGS })
  const soupPlate = (m: Recipe, diet?: 'vegan' | 'veg', out: string[] = []) => pickPlate({ mains: [], veg: [], sides: SIDES, staples: toppingKit(out) }, 1, [], m, new Set(), diet)
  const vegSoup = (p: Partial<Pairing> = {}) => main({ soup: true, stivelse: 'none', groent: 'full', protein: 'none', ...p })

  it('gives a vegetable soup without protein bread and crisp bacon', () => {
    const p = soupPlate(vegSoup())
    expect([p.staple?.id, p.topping?.id]).toEqual(['groft-broed', 'bacon'])
  })

  it('gives a potato soup that lacks nothing bacon all the same', () => {
    expect(soupPlate(vegSoup({ stivelse: 'full', starch_kind: 'potato' })).topping?.id).toBe('bacon')
  })

  it('serves pumpkin seeds on a vegetarian or vegan evening and to a household that eats no pork', () => {
    expect(soupPlate(vegSoup(), 'veg').topping?.id).toBe('graeskarkerner')
    expect(soupPlate(vegSoup(), 'vegan').topping?.id).toBe('graeskarkerner')
    expect(soupPlate(vegSoup(), undefined, ['bacon']).topping?.id).toBe('graeskarkerner')
  })

  it('serves nothing when the evening can have neither', () => {
    expect(soupPlate(vegSoup(), undefined, ['bacon', 'graeskarkerner']).topping).toBeNull()
  })

  it('uses the cuisine ranking: no bacon on an Asian soup', () => {
    expect(soupPlate(vegSoup({ cuisine: 'asiatisk' })).topping?.id).toBe('graeskarkerner')
  })

  it('leaves soups with protein, soups without vegetables and other dishes without a topping', () => {
    expect(soupPlate(vegSoup({ protein: 'some' })).topping).toBeNull()
    expect(soupPlate(vegSoup({ groent: 'none' })).topping).toBeNull()
    expect(soupPlate(main({ stivelse: 'none', protein: 'none', groent: 'full' })).topping).toBeNull()
    expect(soupPlate(vegSoup({ cuisine: 'latin' })).topping).toBeNull()
  })

  it('swaps bacon for its stand-in when the household stops eating pork', () => {
    const d: Dinner[] = [{ day: 3, date: fromDayNo(3), main: vegSoup(), side: null, staple: null, topping: BACON, kept: false }]
    const { dinners } = recheckStaples(d, toppingKit(['bacon']), SETTINGS, fromDayNo(2))
    expect(dinners[0].topping?.id).toBe('graeskarkerner')
  })
})

describe('mains that want a side', () => {
  const FITS = [
    { dish_type: 'burger', priority: 1, side_family: 'pommes_frites', starch_kinds: ['potato', 'other'] },
    { dish_type: 'sandwich', priority: 2, side_family: 'groen_salat', starch_kinds: null },
    { dish_type: 'sandwich', priority: 2, side_family: 'majskolber', starch_kinds: null },
    { dish_type: 'sandwich', priority: 2, side_family: 'pommes_frites', starch_kinds: ['potato', 'other'] },
    { dish_type: 'sandwich', priority: 2, side_family: 'raakost_kaalsalat', starch_kinds: null },
  ]
  const fam = (id: string, side_family: string, p: Partial<Pairing> = {}) => recipe({ id, pairing: pairing({ role: 'side', stivelse: 'none', groent: 'none', protein: 'none', friskhed: 'none', side_family, ...p }) })
  const fries = fam('pommes-frites', 'pommes_frites', { stivelse: 'full', starch_kind: 'potato' })
  const fritters = fam('blomkaalsfritter', 'pommes_frites', { stivelse: 'full', starch_kind: 'bread', groent: 'full' })
  const corn = fam('grillede-majskolber', 'majskolber', { groent: 'full' })
  const slaw = fam('coleslaw', 'raakost_kaalsalat', { groent: 'full', friskhed: 'full' })
  const artichoke = fam('artiskok', 'varme_groentsager', { groent: 'full' })
  const complete = { stivelse: 'full' as const, starch_kind: 'bread' as const, groent: 'full' as const, protein: 'full' as const, friskhed: 'full' as const, tyngde: 'heavy' as const, cuisine: 'amerikansk' }
  const burger = main({ ...complete, wants_side: true }, [], { dish_type: ['burger', 'sandwich'] })
  const hotdog = main({ ...complete, wants_side: true }, [], { dish_type: ['sandwich'] })
  const fitPools = (sides: Recipe[]): Pools => ({ mains: [], veg: [], sides, staples: { ...kit(), fits: FITS } })
  const plateOf = (m: Recipe, sides: Recipe[], asked = false) => pickPlate(fitPools(sides), 1, [], m, new Set(), undefined, undefined, asked)

  it('gives a burger fries, never vegetable fritters or warm vegetables', () => {
    expect(plateOf(burger, [artichoke, fritters, slaw, fries]).side?.id).toBe('pommes-frites')
    expect(plateOf(burger, [artichoke, fritters, slaw]).side).toBeNull()
  })

  it('gives a hotdog salad, corn, fries or coleslaw though it has bread and something fresh', () => {
    expect(plateOf(hotdog, [artichoke, fritters, corn]).side?.id).toBe('grillede-majskolber')
    expect(plateOf(hotdog, [artichoke, slaw]).side?.id).toBe('coleslaw')
  })

  it('uses the same list for + Tilbehør and for Byt', () => {
    expect(plateOf(hotdog, [artichoke, corn], true).side?.id).toBe('grillede-majskolber')
    const d: Dinner[] = [{ day: 1, date: fromDayNo(1), main: hotdog, side: corn, staple: null, kept: false }]
    expect(reshufflePart(d, 1, 'side', fitPools([artichoke, corn, slaw]), SETTINGS, new Set())[0].side?.id).toBe('coleslaw')
  })

  it('gives a complete main without the flag nothing, as before', () => {
    const taco = main(complete, [], { dish_type: ['sandwich'] })
    expect(plateOf(taco, [fries, corn, slaw]).side).toBeNull()
  })
})
