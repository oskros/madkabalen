import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'
import { isFreezable, frozenKeys, frozenLine, thawNames } from './frozen'
import { buildRows, planLines, reconcile, sections, type ListItem } from './shoppingLists'
import { factsFor } from './testFixtures'

const line = (recipe_id: string, raw: string, name: string, category = 'fish'): Line & { sold_frozen: boolean } => ({
  recipe_id, ingredient_index: 0, raw, name, category, parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
  shop: factsFor(name), buy: null, sold_frozen: Boolean(factsFor(name)?.sold_frozen),
})

describe('frozenLine', () => {
  const ok = (raw: string, name: string, dish = 'Ovnbagt fisk') => frozenLine({ raw, name, sold_frozen: factsFor(name)?.sold_frozen }, dish)
  it('takes fillet fish and prawns sold frozen', () => {
    expect(ok('4 laksefileter', 'laks')).toBe(true)
    expect(ok('600 g ferske laksefileter uden skind', 'laks')).toBe(true)
    expect(ok('500 g torskefilet', 'torsk')).toBe(true)
    expect(ok('400 g mørksej', 'mørksej')).toBe(true)
    expect(ok('4 rødspættefileter', 'rødspætte')).toBe(true)
    expect(ok('300 g pillede rejer', 'reje')).toBe(true)
    expect(ok('250 g rå tigerrejer', 'tigerreje')).toBe(true)
    expect(ok('200 g pangasius', 'pangasius')).toBe(true)
  })
  it('leaves smoked, cured and tinned fish', () => {
    expect(ok('200 g røget laks', 'laks')).toBe(false)
    expect(ok('150 g varmrøget laks', 'laks')).toBe(false)
    expect(ok('175 g gravad laks', 'laks')).toBe(false)
    expect(ok('250 g saltet torsk', 'torsk')).toBe(false)
    expect(ok('200 g rejer i lage', 'reje')).toBe(false)
    expect(ok('2 glas håndpillede rejer', 'reje')).toBe(false)
    expect(ok('1 dåse tun', 'tun')).toBe(false)
  })
  it('leaves whole fish, and fish wanted fresh or with skin', () => {
    expect(ok('4 hele rødspætter', 'rødspætte')).toBe(false)
    expect(ok('1 hel torsk', 'torsk')).toBe(false)
    expect(ok('600 g kullerfilet med skind', 'kuller')).toBe(false)
    expect(ok('300 g friskpillede rejer', 'reje')).toBe(false)
    expect(ok('6 rødspættefileter (friske)', 'rødspætte')).toBe(false)
  })
  it('takes a line that offers frozen itself', () => {
    expect(ok('400 g rejer i lage eller fra frost', 'reje')).toBe(true)
  })
  it('leaves fish in a dish eaten raw', () => {
    expect(ok('300 g laksefilet', 'laks', 'Laksetatar med urter')).toBe(false)
    expect(ok('300 g laks', 'laks', 'Tatar af laks')).toBe(false)
    expect(ok('300 g laks', 'laks', 'Poke bowl med laks')).toBe(false)
    expect(ok('200 g torsk', 'torsk', 'Ceviche af torsk')).toBe(false)
    expect(ok('4 laksefileter', 'laks', 'Laksecarpaccio')).toBe(false)
    expect(ok('300 g laks', 'laks', 'Hjemmelavet sushi')).toBe(false)
  })
  it('does not mistake tartar sauce for raw fish', () => {
    expect(ok('4 rødspættefileter', 'rødspætte', 'Rødspættefilet med sauce tatare')).toBe(true)
    expect(ok('800 g torskefileter', 'torsk', 'Fiskefilet med tatarsauce')).toBe(true)
  })
  it('leaves fish not commonly sold frozen', () => {
    expect(ok('1 kg blåmuslinger', 'blåmuslinger')).toBe(false)
    expect(ok('2 makrelfileter', 'makrel')).toBe(false)
  })
})

describe('frozenKeys', () => {
  const dish = (id: string) => ({ a: 'Ovnbagt laks', b: 'Smørrebrød', c: 'Laksetatar' })[id] ?? ''
  it('buys a fish frozen when every recipe can use frozen', () => {
    const lines = [line('a', '4 laksefileter', 'laks'), line('b', '200 g rejer i lage', 'reje')]
    expect([...frozenKeys(lines, dish)]).toEqual(['laks'])
  })
  it('keeps a fish fresh when one recipe in the week needs it fresh', () => {
    expect(frozenKeys([line('a', '4 laksefileter', 'laks'), line('c', '300 g laks', 'laks')], dish).size).toBe(0)
    expect(frozenKeys([line('a', '4 laksefileter', 'laks'), line('b', '100 g røget laks', 'laks')], dish).size).toBe(0)
  })
})

describe('frozen fish on the list', () => {
  const lines = [line('a', '4 laksefileter', 'laks'), line('a', '2 løg', 'løg', 'vegetable')]
  const items = buildList(lines, 4, new Map([['a', 1]]))
  const dishOf = new Map([[1, 'Ovnbagt laks']])
  const frozen = planLines('P', items, dishOf, new Map(), '2026-12-07', new Set(['laks']))
  const fresh = planLines('P', items, dishOf, new Map(), '2026-12-07')
  const row = (l: (typeof frozen)[number], over: Partial<ListItem> = {}): ListItem => ({
    id: crypto.randomUUID(), list_id: 'L', name: l.name, qty: l.qty, unit: l.unit, amount_text: l.amount_text, note: l.note, key: l.key,
    category: l.category, position: 0, checked_at: null, checked_by: null, added_by: null, created_at: '2026-12-06T10:00:00Z',
    plan_id: 'P', plan_date: l.plan_date, recipe_id: l.recipe_id, cleared_at: null, pending: false, have_at: null, family: null,
    merged_into_key: null, merged_into_name: null, kept_apart: false, ...over,
  })

  it('labels frozen fish and files it under Frost, keeping its amount', () => {
    const laks = frozen.find((l) => l.key === 'laks')!
    expect(laks).toMatchObject({ name: 'laks, frost', category: 'frozen', amount_text: '4 fileter, ca. 500 g' })
    expect(frozen.find((l) => l.key === 'løg')).toMatchObject({ name: 'løg', category: 'vegetable' })
    const s = sections(buildRows(frozen.map((l) => row(l)), true))
    expect(s.find((x) => x.id === 'frozen')?.rows.map((r) => r.name)).toEqual(['laks, frost'])
  })
  it('waits for the pantry check like other plan items', () => {
    expect(reconcile('P', frozen, []).insert.find((i) => i.key === 'laks')).toMatchObject({ category: 'frozen', have: false })
  })
  it('relabels the open row in place when the setting changes', () => {
    const open = row(fresh.find((l) => l.key === 'laks')!)
    expect(reconcile('P', frozen, [open]).update).toEqual([{ id: open.id, patch: { name: 'laks, frost', category: 'frozen' } }])
    const was = row(frozen.find((l) => l.key === 'laks')!)
    expect(reconcile('P', fresh, [was]).update).toEqual([{ id: was.id, patch: { name: 'laks', category: 'fish' } }])
  })
  it('leaves bought rows as they were', () => {
    const bought = row(fresh.find((l) => l.key === 'laks')!, { checked_at: '2026-12-06T11:00:00Z' })
    const r = reconcile('P', frozen, [bought])
    expect(r.update).toHaveLength(0)
    expect(r.insert.find((i) => i.key === 'laks')).toBeUndefined()
  })
  it('keeps a category the household chose when nothing about frozen changed', () => {
    const moved = row(frozen.find((l) => l.key === 'løg')!, { category: 'other' })
    expect(reconcile('P', frozen, [moved]).update).toHaveLength(0)
  })
  it('leaves typed items alone', () => {
    const typed = row(fresh.find((l) => l.key === 'laks')!, { plan_id: null })
    const r = reconcile('P', frozen, [typed])
    expect(r.update).toHaveLength(0)
    expect(r.remove).toHaveLength(0)
  })
})

describe('isFreezable', () => {
  it('takes raw meat and poultry a household freezes', () => {
    for (const name of ['hakket oksekød', 'kylling', 'kyllingeoverlår', 'svinemørbrad', 'lammekølle', 'medister', 'pølse', 'andebryst', 'kotelet']) {
      expect(isFreezable(factsFor(name), 'meat')).toBe(true)
    }
  })
  it('leaves cured, smoked and dried meat and cold cuts', () => {
    for (const name of ['parmaskinke', 'skinke', 'kogt skinke', 'chorizo', 'salami', 'pancetta', 'røget spæk', 'leverpostej', 'rullepølse', 'roastbeef', 'hamburgerryg']) {
      expect(isFreezable(factsFor(name), 'meat')).toBe(false)
    }
  })
  it('takes raw fish and shellfish a household freezes', () => {
    for (const name of ['laks', 'torsk', 'torskefilet', 'rødspætte', 'reje', 'tigerreje', 'kammusling', 'makrel', 'sild', 'fiskefars', 'blæksprutte', 'hummer']) {
      expect(isFreezable(factsFor(name), 'fish')).toBe(true)
    }
  })
  it('leaves smoked, pickled, tinned and dried fish, roe, fish sauces and shellfish bought live', () => {
    for (const name of ['røget laks', 'røget makrel', 'kryddersild', 'matjesild', 'spegesild', 'tun', 'tunfisk', 'sardiner', 'ansjos', 'kaviar', 'lakserogn', 'stenbiderrogn', 'løgrom', 'dashi', 'shrimp paste', 'tørrede rejer', 'kippers', 'surimi', 'krabbestang', 'fiskeboller', 'blåmuslinger', 'muslinger', 'vongole', 'østers']) {
      expect(isFreezable(factsFor(name), 'fish')).toBe(false)
    }
  })
  it('goes by the food kind, not the store section the list puts it in', () => {
    const shelved = (name: string, kind: string, shop_category: string) => ({ ...factsFor(name)!, kind, shop_category })
    const sausage = { ...shelved('leverpostej', 'meat', 'chilled'), keeps_chilled: false }
    expect(isFreezable(sausage, 'chilled'), 'bacon and sausages shelved in Køl').toBe(true)
    expect(isFreezable(sausage, 'frozen'), 'moved by hand').toBe(true)
    expect(isFreezable(shelved('leverpostej', 'meat', 'chilled'), 'chilled')).toBe(false)
    expect(isFreezable(shelved('tun', 'fish', 'preserved'), 'preserved')).toBe(false)
    expect(isFreezable(shelved('brød', 'grain', 'bread'), 'bread')).toBe(false)
  })
  it('only counts meat and fish', () => {
    expect(isFreezable(factsFor('kyllingebouillon'), 'spice')).toBe(false)
    expect(isFreezable(factsFor('ærter'), 'frozen')).toBe(false)
  })
})

describe('thawNames', () => {
  const dish = (id: string) => ({ a: 'Ovnbagt laks', b: 'Bolognese' })[id] ?? ''
  const lines = [
    { ...line('a', '4 laksefileter', 'laks'), label: null },
    { ...line('b', '500 g hakket oksekød', 'hakket oksekød', 'meat'), label: null },
    { ...line('b', '2 koteletter', 'kotelet', 'meat'), label: 'koteletter' },
  ]
  it('names fish bought frozen and meat from the freezer per dish, by list label', () => {
    expect([...thawNames(lines, dish, true, new Set(['hakket oksekød', 'kotelet']))]).toEqual([['a', ['laks']], ['b', ['hakket oksekød', 'koteletter']]])
  })
  it('names a line the recipe wants thawed whoever buys it, once per label', () => {
    const rejer = { ...line('a', '400 g rejer fra frost, optøede', 'reje'), label: 'rejer', thaw: true }
    expect([...thawNames([rejer], dish, false, new Set())]).toEqual([['a', ['rejer']]])
    expect([...thawNames([rejer, { ...rejer, thaw: false }], dish, true, new Set())]).toEqual([['a', ['rejer']]])
  })
  it('leaves fish out when the household buys it fresh, and meat nobody took from the freezer', () => {
    expect([...thawNames(lines, dish, false, new Set(['kotelet']))]).toEqual([['b', ['koteletter']]])
  })
})

describe('fish from the freezer', () => {
  const lines = [line('a', '4 laksefileter', 'laks')]
  it('names fish from the freezer for thawing without the frozen-fish setting', () => {
    const dish = () => 'Ovnbagt laks'
    expect([...thawNames([{ ...lines[0], label: null }], dish, false, new Set(['laks']))]).toEqual([['a', ['laks']]])
  })
})
