import { describe, expect, it } from 'vitest'
import { compatible, covered, covers, gaps, goesWith, inSidePool, mainFood, needsSide, condimentSuits, type Condiment } from '../supabase/functions/_shared/pairing'
import { fillPlan, pickSide, reshufflePart, wantsSide } from './planner'
import { dish } from './testFixtures'
import { DEFAULT_PLAN_SETTINGS, type Dinner, type Pairing, type PairingLevel, type Pools, type Recipe, type StarchKind } from './types'
import { fromDayNo } from './dates'

type Has = [PairingLevel, PairingLevel, PairingLevel, PairingLevel]

/** Tags as `stivelse groent protein friskhed`, the order the pairing run reports them in. */
const tags = (role: Pairing['role'], [stivelse, groent, protein, friskhed]: Has, tyngde: Pairing['tyngde'], cuisine: string, over: Partial<Pairing> = {}): Pairing =>
  ({ role, role_confidence: 'sure', stivelse, groent, protein, friskhed, tyngde, cuisine, needs_condiment: false, ...over })

const main = (id: string, has: Has, tyngde: Pairing['tyngde'], cuisine = 'nordisk', over: Partial<Pairing> = {}) =>
  dish(id, { pairing: tags('main', has, tyngde, cuisine, over), heroes: [id] })
const side = (id: string, has: Has, tyngde: Pairing['tyngde'], cuisine = 'neutral', over: Partial<Pairing> = {}) =>
  dish(id, { pairing: tags('side', has, tyngde, cuisine, over), heroes: [id] })

const settings = { ...DEFAULT_PLAN_SETTINGS, days: 1 }
const pick = (m: Recipe, sides: Recipe[], s = settings) =>
  wantsSide(m, s) ? pickSide({ mains: [], veg: [], sides }, 1, [], m, new Set(), undefined, s.sides === 'always' ? 'any' : 'gap') : null

describe('gaps', () => {
  it('counts stivelse, groent and protein only at none', () => {
    expect(gaps(tags('main', ['none', 'some', 'none', 'none'], 'light', 'nordisk'))).toEqual(['stivelse', 'protein'])
    expect(gaps(tags('main', ['some', 'some', 'some', 'none'], 'light', 'nordisk'))).toEqual([])
  })

  it('wants something fresh only on a heavy main without full friskhed', () => {
    expect(gaps(tags('main', ['full', 'full', 'full', 'some'], 'heavy', 'nordisk'))).toEqual(['friskhed'])
    expect(gaps(tags('main', ['full', 'full', 'full', 'none'], 'heavy', 'nordisk'))).toEqual(['friskhed'])
    expect(gaps(tags('main', ['full', 'full', 'full', 'full'], 'heavy', 'nordisk'))).toEqual([])
    expect(gaps(tags('main', ['full', 'full', 'full', 'none'], 'light', 'nordisk'))).toEqual([])
  })

  it('lets a side cover a dimension only at full', () => {
    expect(covers(tags('side', ['full', 'some', 'none', 'full'], 'light', 'neutral'))).toEqual(['stivelse', 'friskhed'])
  })
})

describe('what a side may go with', () => {
  const light = tags('main', ['none', 'full', 'full', 'none'], 'light', 'nordisk')
  it('pairs the same cuisine, a neutral one and the listed neighbours only', () => {
    expect(compatible('nordisk', 'nordisk')).toBe(true)
    expect(compatible('asiatisk', 'neutral')).toBe(true)
    for (const [a, b] of [['nordisk', 'fransk'], ['fransk', 'middelhav'], ['middelhav', 'mellemoestlig'], ['latin', 'amerikansk'], ['indisk', 'mellemoestlig']]) {
      expect(compatible(a, b)).toBe(true)
      expect(compatible(b, a)).toBe(true)
    }
    expect(compatible('nordisk', 'asiatisk')).toBe(false)
    expect(compatible('nordisk', 'middelhav')).toBe(false)
  })

  it('blocks starch on a main that has any starch', () => {
    const potatoes = tags('side', ['full', 'none', 'none', 'none'], 'light', 'neutral')
    expect(goesWith(light, potatoes)).toBe(true)
    expect(goesWith({ ...light, stivelse: 'some' }, potatoes)).toBe(false)
    expect(goesWith({ ...light, stivelse: 'some' }, { ...potatoes, stivelse: 'some' })).toBe(true)
  })

  it('lets a heavy side join a heavy main', () => {
    const gratin = tags('side', ['full', 'full', 'none', 'none'], 'heavy', 'neutral')
    expect(goesWith({ ...light, tyngde: 'heavy' }, gratin)).toBe(true)
  })

  it('counts only the gaps a side fills', () => {
    expect(covered(light, tags('side', ['full', 'full', 'full', 'full'], 'light', 'neutral'))).toEqual(['stivelse'])
  })

  it('keeps condiments and other roles out of the side pool, sure or not', () => {
    expect(inSidePool(side('s', ['full', 'none', 'none', 'none'], 'light'))).toBe(true)
    expect(inSidePool(dish('aioli', { pairing: tags('condiment', ['none', 'none', 'none', 'none'], 'heavy', 'middelhav', { role_confidence: 'unsure' }) }))).toBe(false)
    expect(inSidePool(dish('kage', { pairing: tags('other', ['full', 'none', 'none', 'none'], 'heavy', 'nordisk') }))).toBe(false)
    expect(inSidePool(dish('untagged'))).toBe(true)
  })
})

describe('picking the side', () => {
  it('adds no side when the main lacks nothing', () => {
    const m = main('m', ['full', 'full', 'full', 'none'], 'light')
    expect(needsSide(m)).toBe(false)
    expect(pick(m, [side('s', ['full', 'full', 'none', 'full'], 'light')])).toBeNull()
  })

  it('still adds one every day when the household wants a side every day', () => {
    const m = main('m', ['full', 'full', 'full', 'none'], 'light')
    expect(pick(m, [side('s', ['none', 'full', 'none', 'full'], 'light')], { ...settings, sides: 'always' as const })?.id).toBe('s')
  })

  it('picks the side covering the most gaps', () => {
    const m = main('m', ['none', 'none', 'full', 'none'], 'heavy')
    const sides = [
      side('starch', ['full', 'none', 'none', 'none'], 'light'),
      side('salad', ['none', 'full', 'none', 'full'], 'light'),
      side('potato-salad', ['full', 'full', 'none', 'full'], 'light'),
    ]
    expect(pick(m, sides)?.id).toBe('potato-salad')
  })

  it('adds nothing when no side covers a gap', () => {
    const m = main('m', ['none', 'full', 'full', 'full'], 'light')
    expect(pick(m, [side('salad', ['none', 'full', 'none', 'full'], 'light')])).toBeNull()
  })

  it('skips sides of another cuisine and starch on starch', () => {
    const heavy = main('m', ['some', 'none', 'full', 'none'], 'heavy', 'nordisk')
    const sides = [
      side('kimchi', ['none', 'full', 'none', 'full'], 'light', 'asiatisk'),
      side('gratin', ['none', 'full', 'none', 'none'], 'heavy'),
      side('bread-salad', ['full', 'full', 'none', 'full'], 'light'),
      side('slaw', ['none', 'full', 'none', 'full'], 'light', 'nordisk'),
    ]
    expect(pick(heavy, sides)?.id).toBe('slaw')
  })

  it('never repeats a side within the plan', () => {
    const mains = ['a', 'b', 'c'].map((id) => main(id, ['none', 'full', 'full', 'full'], 'light'))
    const sides = [side('rice', ['full', 'none', 'none', 'none'], 'light'), side('bread', ['full', 'none', 'none', 'none'], 'light')]
    const plan = fillPlan([1, 2, 3].map((day) => ({ day, date: fromDayNo(day), main: null, side: null, kept: false })), { mains, veg: [], sides }, { ...settings, days: 3 })
    const ids = plan.map((s) => s.side?.id).filter(Boolean)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  it('breaks ties by pool order, which the server shuffles', () => {
    const m = main('m', ['none', 'full', 'full', 'full'], 'light')
    const rice = side('rice', ['full', 'none', 'none', 'none'], 'light')
    const bread = side('bread', ['full', 'none', 'none', 'none'], 'light')
    expect(pick(m, [rice, bread])?.id).toBe('rice')
    expect(pick(m, [bread, rice])?.id).toBe('bread')
  })

  it('never picks a condiment, even an unsure one stored as a side', () => {
    const m = main('m', ['none', 'full', 'full', 'full'], 'light', 'middelhav', { needs_condiment: true })
    const aioli = dish('aioli', { pairing: tags('condiment', ['full', 'none', 'none', 'none'], 'light', 'middelhav', { role_confidence: 'unsure' }) })
    expect(pick(m, [aioli])).toBeNull()
  })

  it('swaps a side on request even when the main lacks nothing', () => {
    const m = main('m', ['full', 'full', 'full', 'full'], 'light')
    const a = side('a', ['none', 'full', 'none', 'none'], 'light')
    const b = side('b', ['none', 'full', 'none', 'none'], 'light')
    const pools: Pools = { mains: [m], veg: [], sides: [a, b] }
    const next = reshufflePart([{ day: 1, date: fromDayNo(1), main: m, side: a, kept: false }], 1, 'side', pools, settings, new Set())
    expect(next[0].side?.id).toBe('b')
  })

  it('drops a side that does not go with a new main', () => {
    const old = main('old', ['full', 'full', 'full', 'full'], 'light')
    const wok = main('wok', ['full', 'full', 'full', 'full'], 'light', 'asiatisk')
    const gratin = side('gratin', ['none', 'full', 'none', 'none'], 'heavy', 'nordisk')
    const pools: Pools = { mains: [old, wok], veg: [], sides: [gratin] }
    const next = reshufflePart([{ day: 1, date: fromDayNo(1), main: old, side: gratin, kept: false }], 1, 'main', pools, settings, new Set())
    expect(next[0].main?.id).toBe('wok')
    expect(next[0].side).toBeNull()
  })

  it('falls back to needs_side for a dish without tags', () => {
    expect(needsSide(dish('x', { needs_side: true }))).toBe(true)
    expect(needsSide(dish('x', { needs_side: false }))).toBe(false)
  })
})

describe('must-haves first', () => {
  const spyd = main('spyd', ['none', 'some', 'full', 'some'], 'heavy', 'asiatisk')
  const salad = side('salad', ['none', 'full', 'none', 'full'], 'light', 'asiatisk')
  const slaw = side('slaw', ['none', 'full', 'none', 'full'], 'light')
  const rice = side('rice', ['full', 'none', 'none', 'none'], 'light')
  const noodles = side('noodles', ['full', 'full', 'none', 'full'], 'light', 'asiatisk')
  const jasmine = side('jasmine', ['full', 'none', 'none', 'none'], 'light', 'asiatisk')
  const at = (m: Recipe, s: Recipe | null): Dinner[] => [{ day: 1, date: fromDayNo(1), main: m, side: s, kept: false }]

  it('gives a starchless heavy main a starch side over a salad bringing greens and something fresh', () => {
    expect(pick(spyd, [salad, slaw, rice])?.id).toBe('rice')
    expect(pick(main('m', ['none', 'none', 'full', 'none'], 'heavy'), [slaw, rice])?.id).toBe('rice')
  })

  it('ranks a starch side that also brings greens first', () => {
    expect(pick(spyd, [salad, rice, noodles])?.id).toBe('noodles')
  })

  it('swaps only through starch sides, and cycles back to seen ones before offering a salad', () => {
    const pools: Pools = { mains: [spyd], veg: [], sides: [salad, rice, slaw, noodles, jasmine] }
    let dinners = at(spyd, rice)
    const seen = new Set(['rice'])
    const got: string[] = []
    for (let i = 0; i < 6; i++) {
      dinners = reshufflePart(dinners, 1, 'side', pools, settings, seen)
      const id = dinners[0].side!.id
      got.push(id)
      seen.add(id)
    }
    expect(got.slice(0, 2)).toEqual(['noodles', 'jasmine'])
    expect(got.every((id) => ['rice', 'noodles', 'jasmine'].includes(id))).toBe(true)
  })

  it('falls back to the best other side when no starch side fits the main', () => {
    const nordicRice = side('nordic-rice', ['full', 'none', 'none', 'none'], 'light', 'nordisk')
    expect(pick(spyd, [nordicRice, salad])?.id).toBe('salad')
    const next = reshufflePart(at(spyd, salad), 1, 'side', { mains: [spyd], veg: [], sides: [nordicRice, salad, slaw] }, settings, new Set(['salad']))
    expect(next[0].side?.id).toBe('slaw')
  })

  it('picks as before when the main lacks no must-have', () => {
    const steg = main('steg', ['some', 'some', 'full', 'none'], 'heavy')
    const greens = side('greens', ['none', 'full', 'none', 'none'], 'light')
    expect(pick(steg, [greens, slaw])?.id).toBe('slaw')
    expect(pick(steg, [greens])).toBeNull()
    expect(pick(steg, [greens], { ...settings, sides: 'always' as const })?.id).toBe('greens')
  })
})

// The owner's flagged cases, with the tags the full run gave these recipes.
describe('flagged cases', () => {
  const fiskefrikadeller = main('fiskefrikadeller-med-salat-af-ferskner-kartofler-blomk-l-sennep-og-persille', ['full', 'full', 'full', 'full'], 'light')
  const makrel = main('stegt-makrel-med-kartofler', ['full', 'some', 'full', 'full'], 'light')
  const hasselback = side('hasselback-gr-skar-med-brunet-sm-r', ['none', 'full', 'none', 'some'], 'heavy', 'neutral', { role_confidence: 'unsure' })
  const aeggekage = main('ggekage-med-tomater-og-spr-d-bacon', ['none', 'full', 'full', 'some'], 'heavy', 'nordisk', { role_confidence: 'unsure' })
  const pizza = main('pizza-med-krydret-p-lse-og-spr-d-k-lsalat', ['full', 'full', 'full', 'full'], 'heavy', 'middelhav')
  const frikadeller = main('frikadeller-med-solt-rrede-tomater-og-feta', ['none', 'some', 'full', 'none'], 'heavy', 'nordisk', { needs_condiment: true })
  const gulerod = side('marrokansk-gulerodssalat', ['none', 'full', 'none', 'some'], 'light', 'mellemoestlig')
  const potatoes = side('kogte-kartofler', ['full', 'none', 'none', 'none'], 'light')
  const freshPotatoes = side('kartoffelsalat', ['full', 'some', 'none', 'full'], 'light')

  it('fiskefrikadeller with a peach, potato and cauliflower salad has no groent gap', () => {
    expect(gaps(fiskefrikadeller.pairing!)).not.toContain('groent')
    expect(pick(fiskefrikadeller, [potatoes, freshPotatoes])).toBeNull()
  })

  it('stegt makrel gets no fresh credit from the heavy Hasselback squash', () => {
    expect(covers(hasselback.pairing!)).not.toContain('friskhed')
    expect(pick(makrel, [hasselback])).toBeNull()
  })

  it('æggekage with bacon lacks starch and gets it', () => {
    expect(gaps(aeggekage.pairing!)).toContain('stivelse')
    expect(covered(aeggekage.pairing!, pick(aeggekage, [hasselback, potatoes, freshPotatoes])!.pairing!)).toContain('stivelse')
  })

  it('pizza with a crisp cabbage salad already has everything', () => {
    expect(gaps(pizza.pairing!)).toEqual([])
    expect(pick(pizza, [potatoes, freshPotatoes, gulerod])).toBeNull()
  })

  it('frikadeller with sun-dried tomatoes lacks starch, and freshness since it is heavy', () => {
    expect(gaps(frikadeller.pairing!)).toEqual(['stivelse', 'friskhed'])
    expect(pick(frikadeller, [potatoes, freshPotatoes])?.id).toBe('kartoffelsalat')
  })

  it('one Moroccan carrot salad is not picked for every main', () => {
    const copies = [1, 2, 3].map((n) => ({ ...gulerod, id: `${gulerod.id}-${n}`, heroes: [`gulerod-${n}`] }))
    const mains = [1, 2, 3].map((n) => main(`m${n}`, ['full', 'none', 'full', 'full'], 'light', 'mellemoestlig'))
    const plan = fillPlan([1, 2, 3].map((day) => ({ day, date: fromDayNo(day), main: null, side: null, kept: false })), { mains, veg: [], sides: copies }, { ...settings, days: 3 })
    expect(new Set(plan.map((s) => s.side?.id)).size).toBe(3)
  })
})

const ALL_CUISINES = ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral', 'mellemoestlig', 'indisk', 'asiatisk', 'latin']
/** The live pairing_cuisine_starch rows for the main cuisines. */
const SERVES: Record<Exclude<StarchKind, 'none'>, string[]> = {
  potato: ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral'],
  rice: ALL_CUISINES,
  bread: ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral', 'mellemoestlig', 'indisk', 'latin'],
  pasta: ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral', 'asiatisk'],
  grain: ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral', 'mellemoestlig', 'latin'],
  other: ['nordisk', 'fransk', 'middelhav', 'amerikansk', 'neutral', 'asiatisk', 'latin'],
}
const starch = (id: string, kind: keyof typeof SERVES, cuisine = 'neutral', over: Partial<Pairing> = {}) =>
  side(id, ['full', 'none', 'none', 'none'], 'light', cuisine, { starch_kind: kind, starch_cuisines: SERVES[kind], ...over })

describe('starch by cuisine', () => {
  const curry = main('curry', ['none', 'full', 'full', 'none'], 'light', 'asiatisk')
  const stew = main('stew', ['none', 'full', 'full', 'none'], 'light', 'nordisk')

  it('gives an Asian main rice, not potatoes, even when the potatoes are tagged neutral', () => {
    const potatoes = starch('saltkartofler', 'potato')
    const rice = starch('ris', 'rice')
    expect(goesWith(curry.pairing!, potatoes.pairing!)).toBe(false)
    expect(goesWith(curry.pairing!, rice.pairing!)).toBe(true)
    expect(pick(curry, [potatoes, rice])?.id).toBe('ris')
    expect(pick(curry, [potatoes])).toBeNull()
  })

  it('lets a Nordic main take any starch', () => {
    for (const kind of Object.keys(SERVES)) expect(goesWith(stew.pairing!, starch(kind, kind as keyof typeof SERVES).pairing!)).toBe(true)
  })

  it('serves rice and bread with Indian, bread, grain and rice with Middle-Eastern dishes', () => {
    const dal = main('dal', ['none', 'full', 'full', 'none'], 'light', 'indisk').pairing!
    const tagine = main('tagine', ['none', 'full', 'full', 'none'], 'light', 'mellemoestlig').pairing!
    expect(['rice', 'bread', 'grain', 'potato'].map((k) => goesWith(dal, starch(k, k as keyof typeof SERVES).pairing!))).toEqual([true, true, false, false])
    expect(['rice', 'bread', 'grain', 'potato'].map((k) => goesWith(tagine, starch(k, k as keyof typeof SERVES).pairing!))).toEqual([true, true, true, false])
  })

  it('checks only sides that are a full starch', () => {
    const salad = side('salat-med-croutoner', ['some', 'full', 'none', 'full'], 'light', 'neutral', { starch_kind: 'bread', starch_cuisines: SERVES.bread })
    expect(goesWith(curry.pairing!, salad.pairing!)).toBe(true)
  })
})

describe('soups', () => {
  const soup = (id: string, has: Has, cuisine = 'nordisk') => main(id, has, 'light', cuisine, { soup: true })
  const bread = starch('rugbroed', 'bread')
  const potatoes = starch('kartofler', 'potato')
  const salad = side('salat', ['none', 'full', 'none', 'full'], 'light')
  const beets = side('roedbeder', ['none', 'full', 'none', 'none'], 'light')

  it('never lack protein or something fresh', () => {
    expect(gaps(soup('s', ['none', 'none', 'none', 'none']).pairing!)).toEqual(['stivelse', 'groent'])
    expect(gaps({ ...soup('s', ['some', 'full', 'none', 'none']).pairing!, tyngde: 'heavy' })).toEqual([])
  })

  it('take bread and nothing else', () => {
    const s = soup('jordskokkesuppe', ['none', 'full', 'none', 'none'])
    expect(pick(s, [salad, beets, potatoes, bread])?.id).toBe('rugbroed')
    expect(pick(s, [salad, beets, potatoes])).toBeNull()
  })

  it('take bread or nothing when the household wants a side every day', () => {
    const s = soup('kaalsuppe', ['some', 'full', 'some', 'none'])
    const always = { ...settings, sides: 'always' as const }
    expect(pick(s, [salad, beets, bread], always)?.id).toBe('rugbroed')
    expect(pick(s, [salad, beets], always)).toBeNull()
  })

  it('take a bread typed Bagværk when its pairing makes it a bread side', () => {
    const s = soup('tomatsuppe', ['none', 'full', 'none', 'none'])
    const focaccia = { ...starch('focaccia', 'bread'), meal_type: 'baking' }
    expect(pick(s, [salad, beets, potatoes, focaccia])?.id).toBe('focaccia')
    expect(pick(s, [salad, focaccia], { ...settings, sides: 'always' as const })?.id).toBe('focaccia')
  })

  it('never take sweet baking', () => {
    const s = soup('tomatsuppe', ['none', 'full', 'none', 'none'])
    const kanelsnegle = dish('kanelsnegle', { meal_type: 'baking', pairing: tags('other', ['full', 'none', 'none', 'none'], 'heavy', 'nordisk', { starch_kind: 'bread', starch_cuisines: SERVES.bread }) })
    const kage = dish('kage', { meal_type: 'baking' })
    const knaekbroed = { ...starch('knaekbroed', 'grain'), meal_type: 'baking' }
    for (const sweet of [kanelsnegle, kage, knaekbroed]) expect(inSidePool(sweet)).toBe(false)
    expect(pick(s, [kanelsnegle, kage, knaekbroed])).toBeNull()
    expect(pick(main('stew', ['none', 'full', 'full', 'none'], 'light'), [kanelsnegle, kage, knaekbroed], { ...settings, sides: 'always' as const })).toBeNull()
  })

  it('get no bread when they are a full starch themselves or their cuisine eats none', () => {
    expect(goesWith(soup('ramen', ['full', 'full', 'full', 'none'], 'asiatisk').pairing!, bread.pairing!)).toBe(false)
    expect(goesWith(soup('nudelsuppe', ['none', 'full', 'full', 'none'], 'asiatisk').pairing!, bread.pairing!)).toBe(false)
  })
})

describe('repeats between main and side', () => {
  it('adds no second full salad to a main that has one', () => {
    const steak = main('steak', ['none', 'full', 'full', 'full'], 'light', 'nordisk')
    const slaw = side('slaw', ['full', 'full', 'none', 'full'], 'light')
    expect(goesWith(steak.pairing!, slaw.pairing!)).toBe(false)
    expect(goesWith({ ...steak.pairing!, friskhed: 'some' }, slaw.pairing!)).toBe(true)
  })

  it('never repeats the main’s ingredient family', () => {
    const kaalsuppe = main('frikadeller-med-hvidkaal', ['none', 'full', 'full', 'none'], 'heavy', 'nordisk', { families: ['kål'] })
    const sprouts = side('rosenkaal', ['none', 'full', 'none', 'full'], 'light', 'nordisk', { families: ['kål'] })
    const carrots = side('gulerodssalat', ['none', 'full', 'none', 'full'], 'light', 'nordisk', { families: [] })
    expect(goesWith(kaalsuppe.pairing!, sprouts.pairing!)).toBe(false)
    expect(pick(kaalsuppe, [sprouts, carrots])?.id).toBe('gulerodssalat')
  })
})

describe('any mode keeps the rules', () => {
  it('adds nothing rather than a side that breaks a rule', () => {
    const heavy = main('flaeskesteg', ['full', 'full', 'full', 'full'], 'heavy', 'nordisk')
    const always = { ...settings, sides: 'always' as const }
    const sides = [
      starch('kartofler', 'potato'),
      side('kimchi', ['none', 'full', 'none', 'none'], 'light', 'asiatisk'),
    ]
    expect(pick(heavy, sides, always)).toBeNull()
    expect(pick(heavy, [...sides, side('dampede-groentsager', ['none', 'full', 'none', 'none'], 'light')], always)?.id).toBe('dampede-groentsager')
  })
})

describe('condimentSuits', () => {
  const c = (id: string, goes_with: Condiment['goes_with'], cuisine = 'nordisk'): Condiment =>
    ({ id, name: id, cuisine, is_vegetarian: true, is_vegan: false, is_pescetarian: true, goes_with })
  const dry = (id: string, over: Partial<Recipe>, cuisine = 'nordisk') =>
    ({ ...main(id, ['full', 'full', 'full', 'none'], 'light', cuisine, { needs_condiment: true }), ...over })

  it('names the food a main is built on', () => {
    expect(mainFood({ main_protein: 'fish', is_vegetarian: false })).toBe('fish')
    expect(mainFood({ main_protein: 'pork', is_vegetarian: false })).toBe('meat')
    expect(mainFood({ main_protein: 'red_meat', is_vegetarian: false })).toBe('meat')
    expect(mainFood({ main_protein: 'poultry', is_vegetarian: false })).toBe('poultry')
    expect(mainFood({ main_protein: 'none', is_vegetarian: true })).toBe('veg')
    expect(mainFood({ main_protein: 'none', is_vegetarian: false })).toBeNull()
    expect(mainFood({ main_protein: 'plant', is_vegetarian: true })).toBe('veg')
  })

  it('takes only a sauce served with the main’s fish or meat', () => {
    const torsk = dry('kogt-torsk', { main_protein: 'fish' })
    expect(condimentSuits(torsk, c('dildmayonnaise', ['fish']))).toBe(true)
    expect(condimentSuits(torsk, c('pebersauce', ['meat']))).toBe(false)
    expect(condimentSuits(dry('boeffer', { main_protein: 'red_meat' }), c('pebersauce', ['meat']))).toBe(true)
    expect(condimentSuits(dry('falafel', { main_protein: 'none', is_vegetarian: true }), c('andesauce', ['poultry']))).toBe(false)
  })

  it('lets any-food and untagged sauces go with everything', () => {
    const torsk = dry('kogt-torsk', { main_protein: 'fish' })
    expect(condimentSuits(torsk, c('aioli', ['any']))).toBe(true)
    expect(condimentSuits(torsk, c('remoulade', null))).toBe(true)
  })

  it('takes the main’s own, a neighbouring or a neutral cuisine', () => {
    const fisk = (cuisine: string) => dry('fisk', { main_protein: 'fish' }, cuisine)
    expect(condimentSuits(fisk('fransk'), c('remoulade', null, 'nordisk'))).toBe(true)
    expect(condimentSuits(fisk('asiatisk'), c('remoulade', null, 'nordisk'))).toBe(false)
  })
})
