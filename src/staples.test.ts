import { describe, expect, it } from 'vitest'
import { emptyDinners, fillPlan, pickPlate, recheckStaples, reshufflePart, swapStaple } from './planner'
import { buildList } from './grocery'
import { stapleAmount } from './staples'
import { planSummary, plateMain } from '../supabase/functions/chat/logic'
import { fallbackStaple, nextGreen, nextStaple, pickGreen, sourceStaple, stapleCycle, stapleLabel, stapleVariant, withStaple, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import type { Pairing, ServedTip } from '../supabase/functions/_shared/pairing'
import type { Dinner, PlanSettings, Pools, Recipe } from './types'
import { fromDayNo } from './dates'
import { composedPools, line } from './testFixtures'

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
  staple('ovnfritter', { name: 'sprøde ovnfritter', kind: 'kartofler', starch_kind: 'potato', ingredient: 'kartoffel', per_person: 450, variant_of: 'ovnkartofler' }),
  staple('pasta', { kind: 'pasta', starch_kind: 'pasta', per_person: 80, alternatives: ['glutenfri-pasta'] }),
  staple('glutenfri-pasta', { kind: 'pasta', starch_kind: 'pasta', per_person: 80 }),
  staple('couscous', { kind: 'couscous', starch_kind: 'grain', alternatives: ['quinoa'] }),
  staple('quinoa', { kind: 'quinoa', starch_kind: 'grain' }),
  staple('broed', { name: 'brød', kind: 'brød', starch_kind: 'bread', ingredient: 'brød', per_person: 100, alternatives: ['glutenfri-broed'] }),
  staple('groft-broed', { name: 'groft brød', kind: 'brød', starch_kind: 'bread', ingredient: 'groft brød', per_person: 100, alternatives: ['glutenfri-broed'] }),
  staple('glutenfri-broed', { name: 'glutenfrit brød', kind: 'brød', starch_kind: 'bread', per_person: 100, is_vegan: false }),
  staple('naan', { kind: 'brød', starch_kind: 'bread', per_person: 1, unit: 'stk', is_vegan: false, alternatives: ['basmatiris'] }),
  staple('pita', { name: 'pitabrød', kind: 'brød', starch_kind: 'bread', per_person: 1, unit: 'stk', alternatives: ['glutenfri-broed'] }),
  staple('fladbroed', { name: 'fladbrød', kind: 'brød', starch_kind: 'bread', per_person: 100, is_vegan: false, alternatives: ['pita', 'glutenfri-broed'] }),
  staple('pandebroed', {
    name: 'pandebrød', kind: 'brød', starch_kind: 'bread', ingredient: 'hvedemel', per_person: 1, unit: 'stk', alternatives: ['glutenfri-broed'],
    variant_of: 'fladbroed', tier: 1, prefer_when_time: true, minutes: 15, piece_one: 'pandebrød', piece_many: 'pandebrød',
  }),
  staple('gaerfladbroed', {
    name: 'gærhævede fladbrød', kind: 'brød', starch_kind: 'bread', ingredient: 'hvedemel', per_person: 2, unit: 'stk', alternatives: ['glutenfri-broed'],
    variant_of: 'fladbroed', tier: 2, minutes: 30, passive_minutes: 45, piece_one: 'fladbrød', piece_many: 'fladbrød',
  }),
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
const plainPotato = side('hasselback', { stivelse: 'full', starch_kind: 'potato' })
const SIDES = [plainPotato, cucumber, greens, potSalad]

const pools = (sides: Recipe[] = SIDES, out: string[] = [], mains: Recipe[] = []): Pools => composedPools({ mains, veg: [], sides, staples: kit(out) })
const plate = (m: Recipe, opts: { sides?: Recipe[]; out?: string[]; asked?: boolean; diet?: 'vegan' | 'veg'; dinners?: Dinner[] } = {}) =>
  pickPlate(pools(opts.sides, opts.out, [m]), 1, opts.dinners ?? [], m, new Set(), opts.diet, undefined, opts.asked)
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

  it('serves at most one staple, even when the source names two', () => {
    const m = main({ stivelse: 'none' }, [{ name: 'ris', kind: 'ris', staple: 'ris' }, { name: 'naan', kind: 'brød', staple: 'naan' }])
    expect(plate(m).staple?.id).toBe('ris')
  })

  it('varies the cuisine staple from the evening before', () => {
    const before: Dinner = { day: 0, date: fromDayNo(0), main: null, side: null, staple: STAPLES[3], kept: true }
    expect(plate(main({ stivelse: 'none' }), { dinners: [before] }).staple?.id).toBe('ovnkartofler')
  })

  it('plans staples through a whole week', () => {
    const mains = [main({ stivelse: 'none' }), main({ stivelse: 'none', cuisine: 'asiatisk' })]
    const week = fillPlan(emptyDinners(2), composedPools({ mains, veg: [], sides: SIDES, staples: kit() }), { ...SETTINGS, days: 2 })
    expect(week.map((d) => d.staple?.id).sort()).toEqual(['jasminris', 'kartofler'])
  })
})

describe('gaps with a staple on the plate', () => {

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

  it('swaps ovnkartofler for its variant and back, never planning the variant itself', () => {
    const byId = (id: string) => STAPLES.find((s) => s.id === id)!
    const there = swapStaple(dinners(byId('ovnkartofler')), 1, pools(), SETTINGS, 'variant')
    expect(there[0].staple?.id).toBe('ovnfritter')
    expect(swapStaple(there, 1, pools(), SETTINGS, 'variant')[0].staple?.id).toBe('ovnkartofler')
    expect(stapleVariant(kit(), { id: 'ovnkartofler' }, undefined)?.id).toBe('ovnfritter')
    expect(stapleVariant(kit(['ovnfritter']), byId('ovnkartofler'), undefined)).toBeNull()
    expect(stapleVariant(kit(), byId('kartofler'), undefined)).toBeNull()
    expect(stapleCycle(m, kit(), undefined).map((s) => s.id)).not.toContain('ovnfritter')
  })

  it('fills an empty evening with the full plate when Tilbehør is added', () => {
    const next = reshufflePart(dinners(null), 1, 'side', pools(SIDES, [], [m]), SETTINGS, new Set())
    expect(next[0].staple?.id).toBe('ris')
  })
})

describe('fladbrød: pandebrød when the evening has time, else bought; gærhævede fladbrød only by hand', () => {
  const flat = [{ name: 'fladbrød', kind: 'brød', staple: 'fladbroed' }]
  const at = (m: Recipe, limit: 30 | 45 | 60 | null, diet?: 'vegan') =>
    pickPlate(pools(SIDES, [], [m]), 1, [], m, new Set(), diet, undefined, false, undefined, limit).staple?.id

  it('bakes pandebrød without a limit or with room for its 15 minutes, else buys fladbrød, and never picks gærhævede fladbrød', () => {
    const m = main({ stivelse: 'none', cuisine: 'mellemoestlig' }, flat, { active_minutes: 25 })
    expect(at(m, null)).toBe('pandebroed')
    expect(at(m, 60)).toBe('pandebroed')
    expect(at(m, 45)).toBe('pandebroed')
    expect(at(m, 30)).toBe('fladbroed')
  })

  it("counts the main's waiting time beside the bread's working time", () => {
    const m = main({ stivelse: 'none', cuisine: 'mellemoestlig' }, flat, { active_minutes: 10, passive_minutes: 30 })
    expect(at(m, 60)).toBe('pandebroed')
    expect(at(m, 45)).toBe('fladbroed')
  })

  it('bakes on a vegan evening with time, else serves pita for the bought fladbrød', () => {
    const m = main({ stivelse: 'none', cuisine: 'mellemoestlig' }, flat, { active_minutes: 25 })
    expect(at(m, null, 'vegan')).toBe('pandebroed')
    expect(at(m, 45, 'vegan')).toBe('pandebroed')
    expect(at(m, 30, 'vegan')).toBe('pita')
  })

  it('Byt til climbs the ladder and wraps, ovnkartofler and ovnfritter swap, and Byt goes on past the ladder', () => {
    const m = main({ stivelse: 'none', cuisine: 'mellemoestlig' }, flat)
    const byId = (id: string) => STAPLES.find((s) => s.id === id)!
    const d: Dinner[] = [{ day: 1, date: fromDayNo(1), main: m, side: null, staple: byId('pandebroed'), kept: false }]
    expect(swapStaple(d, 1, pools(), SETTINGS, 'variant')[0].staple?.id).toBe('gaerfladbroed')
    expect(stapleVariant(kit(), byId('fladbroed'), undefined)?.id).toBe('pandebroed')
    expect(stapleVariant(kit(), byId('gaerfladbroed'), undefined)?.id).toBe('fladbroed')
    expect(stapleVariant(kit(), byId('ovnkartofler'), undefined)?.id).toBe('ovnfritter')
    expect(stapleVariant(kit(), byId('ovnfritter'), undefined)?.id).toBe('ovnkartofler')
    expect(stapleVariant(kit(), byId('gaerfladbroed'), 'vegan')?.id).toBe('pandebroed')
    expect(nextStaple(m, 'pandebroed', kit(), undefined)?.id).toBe('couscous')
    expect(nextStaple(m, 'gaerfladbroed', kit(), undefined)?.id).toBe('couscous')
  })

  it('counts pandebrød in whole breads', () => {
    expect(stapleAmount(STAPLES.find((s) => s.id === 'pandebroed')!, 4, 1)).toBe('1 pandebrød')
    expect(stapleAmount(STAPLES.find((s) => s.id === 'pandebroed')!, 4, 4)).toBe('4 pandebrød')
    expect(stapleAmount(STAPLES.find((s) => s.id === 'naan')!, 4, 4)).toBe('4 stk')
    expect(stapleAmount(STAPLES.find((s) => s.id === 'gaerfladbroed')!, 4, 4)).toBe('8 fladbrød')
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
    expect(plate(kokosLime, { diet: 'vegan' }).staple?.id).toBe('jasminris')
    expect(ids(plate(tomKha))).toEqual({ staple: 'jasminris', side: null })
  })

  it('offers an Asian soup the cuisine staples on Byt', () => {
    const soup = main({ soup: true, stivelse: 'none', cuisine: 'asiatisk' })
    expect(stapleCycle(soup, kit(), undefined).map((s) => s.id)).toEqual(['jasminris'])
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
  const soupPlate = (m: Recipe, diet?: 'vegan' | 'veg', out: string[] = []) => pickPlate(composedPools({ mains: [m], veg: [], sides: SIDES, staples: toppingKit(out) }), 1, [], m, new Set(), diet)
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
  it('gives a complete main without the flag nothing, as before', () => {
    const complete = { stivelse: 'full' as const, starch_kind: 'bread' as const, groent: 'full' as const, protein: 'full' as const, friskhed: 'full' as const, tyngde: 'heavy' as const, cuisine: 'amerikansk' }
    const taco = main(complete, [], { dish_type: ['sandwich'] })
    expect(plate(taco, { sides: [plainPotato, cucumber] }).side).toBeNull()
  })

  it('gives a burger the composer ranks a side for one, though it lacks nothing', () => {
    const burger = main({ stivelse: 'full', starch_kind: 'bread', tyngde: 'heavy', cuisine: 'amerikansk', wants_side: true }, [], { dish_type: ['burger'] })
    expect(plate(burger, { sides: [plainPotato, cucumber] }).side?.id).toBe('hasselback')
  })
})

describe('plain salad and vegetable sticks', () => {
  const green = (id: string, sort: number, allowed = true): Staple =>
    ({ id, name: id, kind: 'grønt', starch_kind: null, ingredient: id, per_person: 80, unit: 'g', note: '', sort, alternatives: [], is_vegetarian: true, is_vegan: true, allowed })
  const kitOf = (...s: Staple[]): StapleKit => ({ staples: s, ranks: [] })

  it('takes the least used green the composer offers, never the one served the evening before or after, at most twice a plan', () => {
    const k = kitOf(green('groentsagsstave', 30), green('simpel-salat', 31))
    const offer = ['groentsagsstave', 'simpel-salat']
    expect(pickGreen(k, undefined, offer, [], [])?.id).toBe('groentsagsstave')
    expect(pickGreen(k, undefined, offer, ['groentsagsstave'], [])?.id).toBe('simpel-salat')
    expect(pickGreen(k, undefined, offer, [], ['groentsagsstave'])?.id).toBe('simpel-salat')
    expect(pickGreen(k, undefined, ['simpel-salat'], ['simpel-salat', 'simpel-salat'], [])).toBeNull()
    expect(pickGreen(kitOf(green('simpel-salat', 31, false)), undefined, ['simpel-salat'], [], [])).toBeNull()
  })

  it('turns Byt on a green to the next green the evening can have', () => {
    const k = kitOf(green('groentsagsstave', 30), green('simpel-salat', 31))
    expect(nextGreen('groentsagsstave', k, undefined)?.id).toBe('simpel-salat')
    expect(nextGreen('simpel-salat', k, undefined)?.id).toBe('groentsagsstave')
    expect(nextGreen('simpel-salat', kitOf(green('simpel-salat', 31)), undefined)).toBeNull()
  })

  describe('the salad with honey and its stand-in with agave', () => {
    const honey = { ...green('simpel-salat', 31), alternatives: ['simpel-salat-vegansk'], is_vegan: false }
    const agave = green('simpel-salat-vegansk', 32)
    const k = kitOf(green('groentsagsstave', 30), honey, agave)
    const offer = ['groentsagsstave', 'simpel-salat', 'simpel-salat-vegansk']

    it('serves the salad with honey, and the agave salad on a vegan evening', () => {
      expect(pickGreen(k, undefined, offer, ['groentsagsstave'], [])?.id).toBe('simpel-salat')
      expect(pickGreen(k, 'vegan', offer, ['groentsagsstave'], [])?.id).toBe('simpel-salat-vegansk')
    })

    it('swaps to the agave salad for a vegan household, which the composer offers only the stand-in', () => {
      const home = kitOf(green('groentsagsstave', 30), { ...honey, allowed: false }, agave)
      expect(pickGreen(home, undefined, ['groentsagsstave', 'simpel-salat-vegansk'], ['groentsagsstave'], [])?.id).toBe('simpel-salat-vegansk')
    })

    it('counts the stand-in as the salad, never offering both', () => {
      expect(pickGreen(k, undefined, offer, [], ['simpel-salat-vegansk'])?.id).toBe('groentsagsstave')
      expect(pickGreen(k, undefined, ['simpel-salat', 'simpel-salat-vegansk'], ['simpel-salat', 'simpel-salat-vegansk'], [])).toBeNull()
      expect(nextGreen('groentsagsstave', k, undefined)?.id).toBe('simpel-salat')
      expect(nextGreen('groentsagsstave', k, 'vegan')?.id).toBe('simpel-salat-vegansk')
      expect(nextGreen('simpel-salat', k, undefined)?.id).toBe('groentsagsstave')
      expect(nextGreen('simpel-salat-vegansk', k, 'vegan')?.id).toBe('groentsagsstave')
      expect(nextGreen('simpel-salat', kitOf(honey, agave), undefined)).toBeNull()
    })
  })

  describe('råkost, the third green', () => {
    const honey = { ...green('simpel-salat', 31), alternatives: ['simpel-salat-vegansk'], is_vegan: false }
    const k = kitOf(green('groentsagsstave', 30), honey, green('simpel-salat-vegansk', 32), green('raakost', 33))

    it('comes after the salad in the Byt cycle, then back to the sticks, on a vegan evening too', () => {
      expect(nextGreen('simpel-salat', k, undefined)?.id).toBe('raakost')
      expect(nextGreen('simpel-salat-vegansk', k, 'vegan')?.id).toBe('raakost')
      expect(nextGreen('raakost', k, undefined)?.id).toBe('groentsagsstave')
      expect(nextGreen('raakost', k, 'vegan')?.id).toBe('groentsagsstave')
    })

    it('is served when the composer offers it and the others are used or near', () => {
      const offer = ['simpel-salat', 'simpel-salat-vegansk', 'raakost']
      expect(pickGreen(k, undefined, offer, ['simpel-salat'], [])?.id).toBe('raakost')
      expect(pickGreen(k, undefined, offer, [], ['simpel-salat'])?.id).toBe('raakost')
      expect(pickGreen(k, undefined, ['groentsagsstave', 'simpel-salat'], [], ['groentsagsstave', 'simpel-salat'])).toBeNull()
    })
  })
})
