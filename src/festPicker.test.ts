import { describe, expect, it } from 'vitest'
import { DEFAULT_COURSES } from './festModel'
import type { Candidate, CourseType, Focus } from './festModel'
import { bends, bytNext, fillMenu, pickMenu, repeatOf, swap, type Ctx, type Placed } from './festPicker'

const TYPES: CourseType[] = [
  { course: 'snacks', position: 1, label: 'Snacks', focus_applies: false, kitchen_applies: true, heavy: 'never', max_count: 3 },
  { course: 'forret', position: 2, label: 'Forret', focus_applies: true, kitchen_applies: true, heavy: 'never', max_count: 3, starch_once: true },
  { course: 'mellemret', position: 3, label: 'Mellemret', focus_applies: true, kitchen_applies: true, heavy: 'never', max_count: 3, starch_once: true },
  { course: 'hovedret', position: 4, label: 'Hovedret', focus_applies: true, kitchen_applies: true, heavy: 'always', max_count: 3 },
  { course: 'ost', position: 5, label: 'Ost', focus_applies: false, kitchen_applies: false, heavy: 'light_main', max_count: 3, needs_category: 'cheese' },
  { course: 'dessert', position: 6, label: 'Dessert', focus_applies: false, kitchen_applies: true, heavy: 'light_main', max_count: 3 },
  { course: 'petit_four', position: 7, label: 'Petit four', focus_applies: false, kitchen_applies: false, heavy: 'always', max_count: 3 },
]
const BLANDET: Focus = { focus: 'blandet', position: 1, label: 'Blandet', main_proteins: null, vegetarian: false }
const FISK: Focus = { focus: 'fisk', position: 2, label: 'Fisk og skaldyr', main_proteins: ['fish'], vegetarian: false }

function dish(id: string, over: Partial<Candidate> & { tyngde?: 'heavy' | 'light'; fit?: 'classic' | 'possible'; match?: boolean } = {}): Candidate {
  const { tyngde = 'light', fit = 'classic', match = true, ...rest } = over
  return {
    id, name: id, source_url: null, active_minutes: 20, passive_minutes: 0, tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false,
    proteins: [], heroes: [], season_hits: [], rating: null, main_protein: 'none', off_season: 0,
    pairing: { course_fit: fit, menu_match: match, tyngde },
    ...rest,
  }
}

const ctx = (pools: Ctx['pools'], focus: Focus = BLANDET): Ctx => ({ types: TYPES, pools, focus })

describe('festmenu picker', () => {
  it('fills every place, the hovedret first, in pool order', () => {
    const placed = pickMenu({ forret: 1, hovedret: 1, dessert: 2 }, ctx({
      forret: [dish('rejer')], hovedret: [dish('torsk')], dessert: [dish('is'), dish('sorbet')],
    }))
    expect(placed.map((p) => `${p.course}${p.slot}:${p.recipe?.id}`)).toEqual(['hovedret1:torsk', 'forret1:rejer', 'dessert1:is', 'dessert2:sorbet'])
  })

  it('keeps the meal light, heavy, light: a rich dessert only after a light hovedret, a rich petit four always', () => {
    const pools = { dessert: [dish('mousse', { tyngde: 'heavy' }), dish('sorbet')], petit_four: [dish('trøffel', { tyngde: 'heavy' })] }
    const afterHeavy = pickMenu({ hovedret: 1, dessert: 1, petit_four: 1 }, ctx({ ...pools, hovedret: [dish('flæsk', { tyngde: 'heavy' })] }))
    expect(afterHeavy.find((p) => p.course === 'dessert')?.recipe?.id).toBe('sorbet')
    expect(afterHeavy.find((p) => p.course === 'petit_four')?.recipe?.id).toBe('trøffel')
    const afterLight = pickMenu({ hovedret: 1, dessert: 1 }, ctx({ ...pools, hovedret: [dish('torsk')] }))
    expect(afterLight.find((p) => p.course === 'dessert')?.recipe?.id).toBe('mousse')
  })

  it('Byt on the hovedret keeps a rich dessert already on the menu after a light hovedret', () => {
    const c = ctx({ hovedret: [dish('torsk'), dish('flæsk', { tyngde: 'heavy' }), dish('kylling')], dessert: [dish('mousse', { tyngde: 'heavy' })] })
    const placed = pickMenu({ hovedret: 1, dessert: 1 }, c)
    expect(placed.map((p) => p.recipe?.id)).toEqual(['torsk', 'mousse'])
    const step = bytNext(placed[0], placed, c, new Set())
    expect(step.next?.id).toBe('kylling')
  })

  it('gives ost and dessert at most one rich dish between them', () => {
    const c = ctx({ hovedret: [dish('torsk')], ost: [dish('brie', { tyngde: 'heavy' })], dessert: [dish('mousse', { tyngde: 'heavy' }), dish('sorbet')] })
    const placed = pickMenu({ hovedret: 1, ost: 1, dessert: 1 }, c)
    expect(placed.map((p) => `${p.course}:${p.recipe?.id}`)).toEqual(['hovedret:torsk', 'dessert:mousse', 'ost:brie'])
    expect(bends(placed.find((p) => p.course === 'ost')!, placed, c)).toEqual(['flow'])
    const swapped = bytNext(placed.find((p) => p.course === 'dessert')!, placed, c, new Set())
    expect(swapped.next?.id).toBe('sorbet')
  })

  it('takes a possible dish sharing nothing before one sharing an ingredient', () => {
    const c = ctx({ hovedret: [dish('laks', { heroes: ['dild'] })], forret: [dish('agurk', { fit: 'possible', heroes: ['dild'] }), dish('rødbede', { fit: 'possible', heroes: ['rødbede'] })] })
    expect(pickMenu({ hovedret: 1, forret: 1 }, c).find((p) => p.course === 'forret')?.recipe?.id).toBe('rødbede')
  })

  it('keeps the flow over the theme when the only dish in theme is rich', () => {
    const c: Ctx = { ...ctx({ hovedret: [dish('flæsk', { tyngde: 'heavy' })], forret: [dish('vafler', { tyngde: 'heavy' }), dish('salat', { match: false })] }) }
    const placed = pickMenu({ hovedret: 1, forret: 1 }, c)
    expect(placed.find((p) => p.course === 'forret')?.recipe?.id).toBe('salat')
    expect(bytNext(placed.find((p) => p.course === 'forret')!, placed, c, new Set()).next?.id).toBe('vafler')
  })

  it('leaves out a dish whose do-ahead cannot start in time', () => {
    const c: Ctx = { ...ctx({ dessert: [dish('romtopf'), dish('is')] }), inTime: (r) => r.id !== 'romtopf' }
    expect(pickMenu({ dessert: 1 }, c)[0].recipe?.id).toBe('is')
  })

  it('takes a classic dish of the course first and a possible one only to fill the gap', () => {
    const placed = pickMenu({ forret: 2 }, ctx({ forret: [dish('tærte', { fit: 'possible' }), dish('carpaccio')] }))
    expect(placed.map((p) => p.recipe?.id)).toEqual(['carpaccio', 'tærte'])
  })

  it('keeps to the theme until nothing in it fits, and says so on the card', () => {
    const c = ctx({ forret: [dish('nachos', { match: false }), dish('rejer')], hovedret: [dish('torsk')] })
    const placed = pickMenu({ forret: 1, hovedret: 1 }, c)
    expect(placed.find((p) => p.course === 'forret')?.recipe?.id).toBe('rejer')
    const only = ctx({ forret: [dish('nachos', { match: false })] })
    const off = pickMenu({ forret: 1 }, only)
    expect(off[0].recipe?.id).toBe('nachos')
    expect(bends(off[0], off, only)).toEqual(['theme'])
  })

  it('repeats no hero and no meat or fish, unless the focus is that fish', () => {
    const laks = (id: string) => dish(id, { heroes: ['laks'], proteins: ['laks'], main_protein: 'fish' })
    const torsk = dish('torsk', { heroes: ['torsk'], proteins: ['torsk'], main_protein: 'fish' })
    const pools = { forret: [laks('gravad'), torsk, dish('salat')], hovedret: [laks('laks-ovn')] }
    expect(pickMenu({ forret: 1, hovedret: 1 }, ctx(pools)).find((p) => p.course === 'forret')?.recipe?.id).toBe('salat')
    expect(pickMenu({ forret: 1, hovedret: 1 }, ctx(pools, FISK)).find((p) => p.course === 'forret')?.recipe?.id).toBe('torsk')
  })

  it('prefers what is in season', () => {
    const placed = pickMenu({ dessert: 1 }, ctx({ dessert: [dish('jordbær', { off_season: 5 }), dish('æblekage')] }))
    expect(placed[0].recipe?.id).toBe('æblekage')
  })

  it('Byt gives the next dish not shown yet, never one served in another course', () => {
    const c = ctx({ forret: [dish('a'), dish('b'), dish('c')], hovedret: [dish('b'), dish('h')] })
    const placed = pickMenu({ forret: 1, hovedret: 1 }, c)
    const forret = placed.find((p) => p.course === 'forret')!
    expect(forret.recipe?.id).toBe('a')
    expect(placed.find((p) => p.course === 'hovedret')?.recipe?.id).toBe('b')
    expect(swap(forret, placed, c, new Set())?.id).toBe('c')
  })

  it('Byt goes through the whole pool, then round again in the same order', () => {
    const c = ctx({ forret: [dish('h'), dish('l'), dish('r')] })
    let placed = pickMenu({ forret: 1 }, c)
    let seen = new Set<string>()
    const shown = [placed[0].recipe!.id]
    for (let i = 0; i < 6; i++) {
      const step = bytNext(placed[0], placed, c, seen)
      seen = step.seen
      placed = [{ ...placed[0], recipe: step.next }]
      shown.push(step.next!.id)
    }
    expect(shown).toEqual(['h', 'l', 'r', 'h', 'l', 'r', 'h'])
  })

  it('keeps the dishes it is told to and picks the new places around them', () => {
    const c = ctx({ forret: [dish('a'), dish('b')], hovedret: [dish('h1'), dish('h2')] })
    const kept: Placed[] = [{ course: 'hovedret', slot: 1, recipe: dish('h2') }, { course: 'forret', slot: 2, recipe: dish('a') }]
    const placed = fillMenu({ forret: 1, hovedret: 1 }, c, kept)
    expect(placed.map((p) => `${p.course}${p.slot}:${p.recipe?.id}`)).toEqual(['hovedret1:h2', 'forret1:a'])
  })

  it('names what a dish repeats, on the later of the two only, and lets the focus protein repeat', () => {
    const torsk = (id: string) => dish(id, { heroes: ['torsk'], proteins: ['torsk'], main_protein: 'fish' })
    const placed: Placed[] = [{ course: 'forret', slot: 1, recipe: torsk('suppe') }, { course: 'hovedret', slot: 1, recipe: torsk('ovn') }]
    expect(repeatOf(placed[0], placed, ctx({}))).toBeNull()
    expect(repeatOf(placed[1], placed, ctx({}))).toEqual({ key: 'torsk' })
    expect(repeatOf(placed[1], placed, ctx({}, FISK))).toBeNull()
    const laks = dish('laks', { heroes: ['laks'], proteins: ['laks'], main_protein: 'fish' })
    expect(repeatOf({ course: 'hovedret', slot: 1, recipe: laks }, [placed[0], { course: 'hovedret', slot: 1, recipe: laks }], ctx({}))).toEqual({ protein: 'fish' })
  })

  it('keeps every course to the hovedret\'s kitchen when the menu has none, a dish for any kitchen too, and ost free', () => {
    const k = (id: string, cuisine: string, over = {}) => dish(id, { ...over, pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine } })
    const c = ctx({
      hovedret: [k('wok', 'asiatisk')],
      forret: [k('jordskok', 'nordisk'), k('dumplings', 'asiatisk')],
      dessert: [k('æble', 'nordisk'), k('sorbet', 'neutral')],
      ost: [k('brie', 'fransk')],
    })
    const placed = pickMenu({ forret: 1, hovedret: 1, ost: 1, dessert: 1 }, c)
    expect(placed.map((p) => p.recipe?.id)).toEqual(['wok', 'dumplings', 'sorbet', 'brie'])
    const given = pickMenu({ forret: 1, hovedret: 1 }, { ...c, cuisine: 'nordisk' })
    expect(given.find((p) => p.course === 'forret')?.recipe?.id).toBe('jordskok')
  })

  it('bends the kitchen last of all but the theme, and says so on the card', () => {
    const k = (id: string, cuisine: string) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine } })
    const c = ctx({ hovedret: [k('wok', 'asiatisk')], forret: [k('jordskok', 'nordisk')] })
    const placed = pickMenu({ forret: 1, hovedret: 1 }, c)
    const forret = placed.find((p) => p.course === 'forret')!
    expect(forret.recipe?.id).toBe('jordskok')
    expect(bends(forret, placed, c)).toEqual(['kitchen'])
    expect(bends(placed.find((p) => p.course === 'hovedret')!, placed, c)).toEqual([])
  })

  it('takes a festive hovedret before an everyday one, even out of season', () => {
    const c = ctx({ hovedret: [dish('wok', { pairing: { course_fit: 'classic', menu_match: true, festive: false } }), dish('and', { off_season: 2, pairing: { course_fit: 'classic', menu_match: true, festive: true } })] })
    expect(pickMenu({ hovedret: 1 }, c)[0].recipe?.id).toBe('and')
    const only = ctx({ hovedret: [dish('wok', { pairing: { course_fit: 'classic', menu_match: true, festive: false } })] })
    const placed = pickMenu({ hovedret: 1 }, only)
    expect(placed[0].recipe?.id).toBe('wok')
    expect(bends(placed[0], placed, only)).toEqual(['festive'])
  })

  it('serves a key vegetable in one course only, but lets a garnish repeat', () => {
    const veg = (id: string, keys: string[], seen: string[], heroes: string[] = seen) => dish(id, { heroes, pairing: { course_fit: 'classic', menu_match: true, veg_keys: keys, veg_seen: seen } })
    const c = ctx({
      hovedret: [veg('lyssej', ['porre'], ['porre', 'krydderurter'], ['krydderurter'])],
      forret: [veg('jordskok-porre', ['jordskok', 'porre'], ['jordskok', 'porre']), veg('rødbede', ['rødbede'], ['rødbede', 'krydderurter'])],
    })
    const placed = pickMenu({ forret: 1, hovedret: 1 }, c)
    expect(placed.find((p) => p.course === 'forret')?.recipe?.id).toBe('rødbede')
    const only = ctx({ hovedret: c.pools.hovedret, forret: [c.pools.forret![0]] })
    const bent = pickMenu({ forret: 1, hovedret: 1 }, only)
    const lyssej = bent.find((p) => p.course === 'hovedret')!
    expect(repeatOf(lyssej, bent, only)).toEqual({ key: 'porre' })
  })

  it('gives way on the kitchen before it serves the same meat or fish twice', () => {
    const k = (id: string, cuisine: string, main_protein: Candidate['main_protein']) => dish(id, { main_protein, pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine } })
    const c = ctx({ hovedret: [k('laks', 'nordisk', 'fish')], forret: [k('rejer', 'nordisk', 'fish'), k('carpaccio', 'middelhav', 'red_meat')] })
    const placed = pickMenu({ forret: 1, hovedret: 1 }, { ...c, cuisine: 'nordisk' })
    const forret = placed.find((p) => p.course === 'forret')!
    expect(forret.recipe?.id).toBe('carpaccio')
    expect(bends(forret, placed, { ...c, cuisine: 'nordisk' })).toEqual(['kitchen'])
  })

  it('fills the mellemret before the forret, so a mellemret of fish only leaves the forret to change the protein', () => {
    const p = (id: string, main_protein: Candidate['main_protein']) => dish(id, { main_protein })
    const placed = pickMenu({ forret: 1, mellemret: 1, hovedret: 1 }, ctx({ hovedret: [p('steg', 'pork')], forret: [p('laks', 'fish'), p('suppe', 'none')], mellemret: [p('kammusling', 'fish')] }))
    expect(placed.map((x) => x.recipe?.id)).toEqual(['steg', 'kammusling', 'suppe'])
  })

  it('takes a neighbour of the hovedret\'s kitchen when the menu has none, never when the family chose one', () => {
    const k = (id: string, cuisine: string) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine } })
    const neighbours = [{ cuisine: 'fransk', neighbour: 'nordisk' }]
    const c: Ctx = { ...ctx({ hovedret: [k('and', 'nordisk')], forret: [k('dumplings', 'asiatisk'), k('terrine', 'fransk')] }), neighbours }
    const placed = pickMenu({ forret: 1, hovedret: 1 }, c)
    const forret = placed.find((p) => p.course === 'forret')!
    expect(forret.recipe?.id).toBe('terrine')
    expect(bends(forret, placed, c)).toEqual([])
    const chosen = { ...c, cuisine: 'nordisk' }
    const strict = pickMenu({ forret: 1, hovedret: 1 }, chosen)
    expect(bends(strict.find((p) => p.course === 'forret')!, strict, chosen)).toEqual(['kitchen'])
  })

  it('serves cheese as the ost course, a chutney only when nothing else is there', () => {
    const ost = (id: string, met: boolean) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', needs_met: met } })
    expect(pickMenu({ ost: 1 }, ctx({ ost: [ost('chutney', false), ost('manchego', true)] }))[0].recipe?.id).toBe('manchego')
    const only = ctx({ ost: [ost('chutney', false)] })
    const placed = pickMenu({ ost: 1 }, only)
    expect(placed[0].recipe?.id).toBe('chutney')
    expect(bends(placed[0], placed, only)).toEqual(['role'])
  })

  it('serves one starch-heavy course before the hovedret, and names the second', () => {
    const s = (id: string, starchy: boolean) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', starchy } })
    const c = ctx({ forret: [s('risotto', true), s('tatar', false)], mellemret: [s('pasta', true)], dessert: [s('kage', true)] })
    const placed = pickMenu({ forret: 1, mellemret: 1, dessert: 1 }, c)
    expect(Object.fromEntries(placed.map((p) => [p.course, p.recipe?.id]))).toEqual({ forret: 'tatar', mellemret: 'pasta', dessert: 'kage' })
    const only = ctx({ forret: [s('risotto', true)], mellemret: [s('pasta', true)] })
    const bent = pickMenu({ forret: 1, mellemret: 1 }, only)
    expect(bends(bent.find((p) => p.course === 'forret')!, bent, only)).toEqual([])
    expect(bends(bent.find((p) => p.course === 'mellemret')!, bent, only)).toEqual(['starch'])
  })

  it('keeps a key vegetable out of season off the menu, but gives way on it before the kitchen', () => {
    const v = (id: string, cuisine: string, off: string[]) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine, veg_off: off } })
    const c = { ...ctx({ forret: [v('gazpacho', 'middelhav', ['agurk', 'tomat']), v('suppe', 'nordisk', [])] }), cuisine: 'middelhav' }
    const placed = pickMenu({ forret: 1 }, c)
    expect(placed[0].recipe?.id).toBe('gazpacho')
    expect(bends(placed[0], placed, c)).toEqual(['season'])
    const two = ctx({ forret: [v('gazpacho', 'middelhav', ['agurk']), v('carpaccio', 'middelhav', [])] })
    expect(pickMenu({ forret: 1 }, two)[0].recipe?.id).toBe('carpaccio')
  })

  it('keeps a cold dish off a winter forret, but gives way on it after the season and before the kitchen', () => {
    const w = (id: string, cuisine: string, cold: boolean, off: string[] = []) => dish(id, { pairing: { course_fit: 'classic', menu_match: true, tyngde: 'light', cuisine, cold_off: cold, veg_off: off } })
    const two = ctx({ forret: [w('carpaccio', 'nordisk', true), w('suppe', 'nordisk', false)] })
    expect(pickMenu({ forret: 1 }, two)[0].recipe?.id).toBe('suppe')
    const c = { ...ctx({ forret: [w('carpaccio', 'middelhav', true), w('suppe', 'nordisk', false)] }), cuisine: 'middelhav' }
    const placed = pickMenu({ forret: 1 }, c)
    expect(placed[0].recipe?.id).toBe('carpaccio')
    expect(bends(placed[0], placed, c)).toEqual(['cold'])
    const season = ctx({ forret: [w('carpaccio', 'nordisk', true), w('gazpacho', 'nordisk', false, ['agurk'])] })
    expect(pickMenu({ forret: 1 }, season)[0].recipe?.id).toBe('gazpacho')
  })

  it('leaves a place empty when its pool is', () => {
    expect(pickMenu({ snacks: 1 }, ctx({}))[0].recipe).toBeNull()
  })
})

describe('a new festmenu', () => {
  it('starts with a forret, a hovedret and a dessert, and no snacks, mellemret, ost or petit four', () => {
    expect(DEFAULT_COURSES).toEqual({ forret: 1, hovedret: 1, dessert: 1 })
  })
})
