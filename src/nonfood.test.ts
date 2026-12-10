import { describe, expect, it } from 'vitest'
import { matches, placeOf, rank, readTyped, shopItemOf, summarise, type Learned, type Past, type ShopItem } from './addSearch'
import { buildRows, groupChoices, groupOf, isPending, openSections, reconcile, sections, STORE_GROUPS, type PlanLine } from './shoppingLists'
import { stageOf } from './haveStages'
import { factsFor, listItem } from './testFixtures'

const SHOP: ShopItem[] = [
  { name: 'toiletpapir', category: 'household', uses: 1500, aliases: ['wc-papir', 'toiletruller'] },
  { name: 'køkkenrulle', category: 'household', uses: 1500, aliases: ['køkkenruller'] },
  { name: 'bleer', category: 'kids', uses: 1500, aliases: ['ble', 'bleer str 4'] },
  { name: 'plaster', category: 'personal', uses: 300, aliases: ['børne plastre'] },
  { name: 'tandpasta', category: 'personal', uses: 900, aliases: [] },
  { name: 'hvidvin', category: 'drinks', uses: 500, aliases: [] },
]
const CATALOG = [
  { name: 'blegselleri', recipes: 400, family: null },
  { name: 'blomkål', recipes: 1052, family: null },
  { name: 'tomat', recipes: 3000, family: null },
  { name: 'hvidvin', recipes: 1310, family: null },
]
const NONE: Learned = { household: {}, mine: {} }

let n = 0
const past = (over: Partial<Past>): Past => ({
  id: String(n++), list_id: 'L', name: 'Tomat', key: 'tomat', category: 'vegetable', qty: null, unit: null, family: null,
  plan_id: null, created_at: '2026-11-01T10:00:00Z', checked_at: null, ...over,
})

describe('shop items in suggestions', () => {
  it('puts toiletpapir first for toi and bleer for ble, above ingredients with more recipes', () => {
    expect(rank('toi', [], CATALOG, SHOP).map((k) => k.key)[0]).toBe('toiletpapir')
    expect(rank('ble', [], CATALOG, SHOP).map((k) => k.key)).toEqual(['bleer', 'blegselleri'])
  })

  it('finds an item through its alias and carries its category to the hit', () => {
    const { hits } = matches('wc', [], CATALOG, false, 8, SHOP)
    expect(hits[0]).toMatchObject({ key: 'toiletpapir', name: 'toiletpapir', category: 'household' })
  })

  it('lets the shop catalogue file an ingredient that is also a drink', () => {
    const got = rank('hvidv', [], CATALOG, SHOP)
    expect(got.map((k) => [k.key, k.category])).toEqual([['hvidvin', 'drinks']])
  })

  it("ranks the household's own past items first, also when typed through an alias", () => {
    const known = summarise([past({ name: 'Toiletpapir', key: 'toiletpapir', category: 'household' }), past({ name: 'Tomatpuré', key: 'tomatpuré', category: 'preserved' })])
    expect(rank('to', known, CATALOG, SHOP).map((k) => k.key)).toEqual(['toiletpapir', 'tomatpuré', 'tomat'])
    expect(rank('wc', known, CATALOG, SHOP).map((k) => k.key)).toEqual(['toiletpapir'])
  })

  it('suggests a free-text item the household added before', () => {
    const known = summarise([past({ name: 'Lego', key: 'lego', category: 'unfiled' })])
    expect(rank('le', known, CATALOG, SHOP)[0]).toMatchObject({ name: 'Lego', category: 'unfiled' })
  })
})

describe('reading a typed name', () => {
  it('resolves plurals, alternative words and pack sizes to the catalogue item', () => {
    expect(shopItemOf('Køkkenruller', SHOP)?.name).toBe('køkkenrulle')
    expect(shopItemOf(' WC-papir ', SHOP)?.name).toBe('toiletpapir')
    expect(shopItemOf('Bleer str 4', SHOP)?.name).toBe('bleer')
    expect(shopItemOf('Lego', SHOP)).toBeNull()
  })

  it('keeps the size in "bleer str 4" instead of reading it as four packs', () => {
    expect(readTyped('bleer str 4', SHOP, true)).toEqual({ name: 'bleer str 4', qty: null, unit: null })
    expect(readTyped('2 køkkenruller', SHOP, true)).toEqual({ name: 'køkkenruller', qty: 2, unit: null })
    expect(readTyped('2 Køkkenruller', SHOP, true)).toEqual({ name: 'køkkenruller', qty: 2, unit: null })
    expect(readTyped('Earl Grey', SHOP, false)).toEqual({ name: 'Earl Grey', qty: null, unit: null })
  })
})

describe('where a new line goes', () => {
  it('files a typed shop item in its own section', () => {
    expect(placeOf('Toiletpapir', undefined, SHOP, NONE, false, [])).toEqual({ key: 'toiletpapir', category: 'household' })
    expect(placeOf('Børne plastre', undefined, SHOP, NONE, false, [])).toEqual({ key: 'plaster', category: 'personal' })
  })

  it("remembers the household's own choice next time the same thing is added", () => {
    const learned: Learned = { household: { bleer: 'personal', lego: 'kids' }, mine: {} }
    expect(placeOf('Bleer', undefined, SHOP, learned, false, []).category).toBe('personal')
    expect(placeOf('Lego', undefined, SHOP, learned, false, [])).toEqual({ key: '', category: 'kids' })
  })

  it("uses a person's own choice on their private list, and the household's on shared lists", () => {
    const learned: Learned = { household: { lego: 'kids' }, mine: { lego: 'tools' } }
    expect(placeOf('Lego', undefined, SHOP, learned, true, []).category).toBe('tools')
    expect(placeOf('Lego', undefined, SHOP, learned, false, []).category).toBe('kids')
  })

  it('leaves an unknown name to the database, which knows the ingredients', () => {
    expect(placeOf('Lego', undefined, SHOP, NONE, false, [])).toEqual({ key: '', category: 'other' })
    expect(placeOf('Tomat', { key: 'tomat', category: 'other' }, SHOP, NONE, false, [])).toEqual({ key: 'tomat', category: 'other' })
  })

  it('reuses where the same thing went before when nobody chose', () => {
    expect(placeOf('Earl grey', undefined, SHOP, NONE, false, [{ key: 'earl grey', category: 'pantry' }]).category).toBe('pantry')
    expect(placeOf('Earl grey', undefined, SHOP, NONE, false, [{ key: 'earl grey', category: 'unfiled' }]).category).toBe('other')
  })
})

describe('sections for non-food', () => {
  const item = (name: string, key: string, category: string) => listItem({ name, key, category, plan_id: null })

  it('puts household, care and baby goods in one Husholdning og pleje zone, and unknown typed items in Andet, not Kolonial', () => {
    const rows = buildRows([
      item('Toiletpapir', 'toiletpapir', 'household'), item('Tandpasta', 'tandpasta', 'personal'), item('Bleer', 'bleer', 'kids'),
      item('Mayonnaise', 'mayonnaise', 'other'), item('Lego', 'lego', 'unfiled'), item('Hvidvin', 'hvidvin', 'drinks'),
    ], true)
    expect(sections(rows).map((s) => [s.label, s.rows.map((r) => r.name)])).toEqual([
      ['Kolonial', ['Mayonnaise']], ['Drikkevarer', ['Hvidvin']], ['Husholdning og pleje', ['Toiletpapir', 'Tandpasta', 'Bleer']], ['Andet', ['Lego']],
    ])
  })

  it('gives every zone its own colour and leaves Andet neutral', () => {
    const tones = STORE_GROUPS.filter((g) => g.id !== 'unfiled').map((g) => g.tone)
    expect(new Set(tones).size).toBe(tones.length)
    expect(STORE_GROUPS.find((g) => g.id === 'chilled')!.tone).toBe('dairy')
    expect(STORE_GROUPS.find((g) => g.id === 'household')!.tone).toBe('house')
    expect(STORE_GROUPS.find((g) => g.id === 'unfiled')!.tone).toBe('staple')
  })

  it('files kitchen equipment a recipe needs under Husholdning og pleje', () => {
    expect(groupOf('equipment').label).toBe('Husholdning og pleje')
  })

  it('keeps tools with household goods on grocery lists and apart on other lists', () => {
    expect(groupOf('tools').id).toBe('household')
    expect(groupOf('tools', false).label).toBe('Byggemarked')
    expect(groupChoices().map((g) => g.id)).not.toContain('tools')
    expect(groupChoices(false).map((g) => g.id)).toContain('tools')
    const rows = buildRows([item('Skruer', 'skruer', 'tools'), item('Opvasketabs', 'opvasketabs', 'household')], true)
    expect(sections(rows).map((s) => [s.label, s.rows.map((r) => r.name)])).toEqual([['Husholdning og pleje', ['Opvasketabs', 'Skruer']]])
    expect(sections(rows, false).map((s) => s.label)).toEqual(['Husholdning og pleje', 'Byggemarked'])
  })

  it('keeps Andet out of the choices when moving an item', () => {
    expect(groupChoices().map((g) => g.id)).not.toContain('unfiled')
    expect(groupChoices(false).map((g) => g.id)).not.toContain('unfiled')
  })

  it('still files unknown items on non-grocery lists under Andet', () => {
    const rows = buildRows([item('Maling', 'maling', 'other'), item('Ting', 'ting', 'unfiled')], true)
    expect(openSections(rows, 'varegruppe', false).map((s) => [s.label, s.rows.length])).toEqual([['Andet', 2]])
  })
})

describe('non-food stays out of planning', () => {
  const typed = listItem({ id: 'T', name: 'Toiletpapir', key: 'toiletpapir', category: 'household', plan_id: null })
  const line: PlanLine = { plan_id: 'P', plan_date: '2026-12-10', recipe_id: null, key: 'tomat', name: 'Tomat', category: 'vegetable', qty: 2, unit: null, amount_text: null, note: null }

  it('is never touched when a plan feeds the list', () => {
    const r = reconcile('P', [line], [typed])
    expect(r.remove).toEqual([])
    expect(r.update).toEqual([])
    expect(r.insert.map((i) => i.key)).toEqual(['tomat'])
  })

  it('never waits in the have review, never counts as a pantry staple, and sits on the shelf stage', () => {
    expect(isPending(typed)).toBe(false)
    expect(factsFor(typed.key)).toBeNull()
    expect(stageOf(typed)).toBe('pantry')
  })

  it('keeps its own row instead of merging with a recipe ingredient', () => {
    const planned = listItem({ id: 'R', name: 'Tomat', key: 'tomat', category: 'vegetable', plan_id: 'P' })
    expect(buildRows([typed, planned], true).map((r) => r.parts.length)).toEqual([1, 1])
  })

  it('shares a row with the plan when a typed drink is the same thing a recipe needs', () => {
    const wine = listItem({ id: 'W', name: 'Hvidvin', key: 'hvidvin', category: 'drinks', plan_id: null })
    const cooking = listItem({ id: 'C', name: 'Hvidvin', key: 'hvidvin', category: 'drinks', plan_id: 'P' })
    expect(buildRows([wine, cooking], true).map((r) => r.parts.length)).toEqual([2])
  })
})
