import { describe, expect, it } from 'vitest'
import { compatible, covered, covers, gaps, goesWith, inSidePool, needsSide, pickCondiment, type Condiment } from './pairing'
import { fillPlan, pickSide, reshufflePart, wantsSide } from './planner'
import { dish } from './testFixtures'
import { DEFAULT_PLAN_SETTINGS, type Pairing, type PairingLevel, type Pools, type Recipe } from './types'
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

  it('never puts a heavy side on a heavy main', () => {
    const gratin = tags('side', ['full', 'full', 'none', 'none'], 'heavy', 'neutral')
    expect(goesWith(light, gratin)).toBe(true)
    expect(goesWith({ ...light, tyngde: 'heavy' }, gratin)).toBe(false)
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
    expect(pick(m, [side('s', ['none', 'full', 'none', 'full'], 'light')], { ...settings, sides: 'always' })?.id).toBe('s')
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

  it('skips sides of another cuisine, heavy on heavy and starch on starch', () => {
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
    const a = side('a', ['none', 'full', 'none', 'full'], 'light')
    const b = side('b', ['none', 'full', 'none', 'full'], 'light')
    const pools: Pools = { mains: [m], veg: [], sides: [a, b] }
    const next = reshufflePart([{ day: 1, date: fromDayNo(1), main: m, side: a, kept: false }], 1, 'side', pools, settings, new Set())
    expect(next[0].side?.id).toBe('b')
  })

  it('drops a side that does not go with a new main', () => {
    const old = main('old', ['full', 'full', 'full', 'full'], 'light')
    const heavy = main('heavy', ['full', 'full', 'full', 'full'], 'heavy')
    const gratin = side('gratin', ['none', 'full', 'none', 'none'], 'heavy')
    const pools: Pools = { mains: [old, heavy], veg: [], sides: [gratin] }
    const next = reshufflePart([{ day: 1, date: fromDayNo(1), main: old, side: gratin, kept: false }], 1, 'main', pools, settings, new Set())
    expect(next[0].main?.id).toBe('heavy')
    expect(next[0].side).toBeNull()
  })

  it('falls back to needs_side for a dish without tags', () => {
    expect(needsSide(dish('x', { needs_side: true }))).toBe(true)
    expect(needsSide(dish('x', { needs_side: false }))).toBe(false)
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

describe('pickCondiment', () => {
  const c = (id: string, cuisine: string, over: Partial<Condiment> = {}): Condiment =>
    ({ id, name: id, cuisine, is_vegetarian: true, is_vegan: false, is_pescetarian: true, ...over })
  const dry = (id: string, cuisine: string) => main(id, ['full', 'full', 'full', 'none'], 'light', cuisine, { needs_condiment: true })

  it('suggests nothing for a main that is not dry', () => {
    expect(pickCondiment(main('m', ['full', 'full', 'full', 'none'], 'light'), [c('aioli', 'neutral')])).toBeNull()
  })

  it('prefers the main’s own cuisine, then a neighbour or neutral', () => {
    const pool = [c('tzatziki', 'mellemoestlig'), c('remoulade', 'nordisk'), c('salsa', 'latin')]
    expect(pickCondiment(dry('fisk', 'nordisk'), pool)?.id).toBe('remoulade')
    expect(pickCondiment(dry('fisk', 'fransk'), pool)?.id).toBe('remoulade')
    expect(pickCondiment(dry('fisk', 'asiatisk'), pool)).toBeNull()
  })

  it('gives the same main the same condiment every time and spreads mains across them', () => {
    const pool = ['a', 'b', 'c', 'd'].map((id) => c(id, 'nordisk'))
    const one = dry('fisk-1', 'nordisk')
    expect(pickCondiment(one, pool)?.id).toBe(pickCondiment(one, [...pool])?.id)
    const picks = new Set(Array.from({ length: 20 }, (_, i) => pickCondiment(dry(`fisk-${i}`, 'nordisk'), pool)?.id))
    expect(picks.size).toBeGreaterThan(1)
  })

  it('leaves out condiments the evening’s diet rules out', () => {
    const pool = [c('bearnaise', 'nordisk', { is_vegan: false }), c('vegan-mayo', 'nordisk', { is_vegan: true })]
    expect(pickCondiment(dry('falafel', 'nordisk'), pool, (x) => x.is_vegan)?.id).toBe('vegan-mayo')
  })
})
