import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Plan } from './api'
import { dinnerDay, freezerChanges, needsDate, freezerChosen, freezerHave, freezerPlans, haveStages, reviewSummary, stageGroups, stageOf, toggleFreezer, toListCount } from './haveStages'
import { buildRows, reconcile, rowTotal, type ListItem, type PlanLine } from './shoppingLists'
import { setShopFacts } from './shopFacts'
import { SHOP_FACTS } from './testFixtures'

const plan = (id: string, freezer: string[] = []): Plan => ({ id, status: 'locked', settings: {} as Plan['settings'], dinners: [], freezer })
const item = (over: Partial<ListItem>): ListItem => ({
  id: crypto.randomUUID(), list_id: 'L', name: 'X', qty: null, unit: null, amount_text: null, note: null, key: 'x', category: 'other',
  position: 0, checked_at: null, checked_by: null, added_by: null, created_at: '2026-12-06T10:00:00Z', plan_id: 'P', plan_date: null,
  recipe_id: null, cleared_at: null, pending: true, have_at: null, family: null, merged_into_key: null, merged_into_name: null, ...over,
})
const at = (key: string, category: string, name = key) => stageOf({ key, category, name })
const laks = { key: 'laks', name: 'laks' }

describe('stageOf', () => {
  it('asks about freezable meat and fish, frozen goods and bread in the freezer stage', () => {
    expect(at('hakket oksekød', 'meat')).toBe('freezer')
    expect(at('laks', 'fish')).toBe('freezer')
    expect(at('laks', 'frozen', 'Laks, frost')).toBe('freezer')
    expect(at('ærter', 'frozen')).toBe('freezer')
    expect(at('frostgrønt', 'frozen')).toBe('freezer')
    expect(at('spinat', 'vegetable', 'Frossen spinat')).toBe('freezer')
    for (const key of ['rugbrød', 'burgerbolle', 'pitabrød', 'tortilla', 'naan', 'fladbrød', 'baguette']) expect(at(key, 'grain')).toBe('freezer')
    expect(at('boller', 'other')).toBe('freezer')
  })
  it('asks about perishables, cured meat and smoked fish in the fresh stage', () => {
    for (const [key, category] of [['gulerødder', 'vegetable'], ['citron', 'fruit'], ['persille', 'vegetable'], ['mælk', 'dairy'], ['æg', 'egg'], ['parmesan', 'cheese'], ['skinke', 'meat'], ['røget laks', 'fish'], ['blåmuslinger', 'fish'], ['smør', 'dairy']]) {
      expect(at(key, category)).toBe('fresh')
    }
  })
  it('asks about everything else in the long-life stage', () => {
    for (const [key, category] of [['hvedemel', 'grain'], ['ris', 'grain'], ['kikærter', 'legume'], ['spidskommen', 'spice'], ['olivenolie', 'oil'], ['hønsebouillon', 'other'], ['tun', 'fish'], ['ansjos', 'fish'], ['brødkrummer', 'grain'], ['knækbrød', 'grain'], ['tortillachips', 'grain'], ['bagepapir', 'equipment'], ['noget', 'ukendt']]) {
      expect(at(key, category)).toBe('pantry')
    }
  })
})

describe('haveStages', () => {
  it('puts every item in exactly one stage, in kitchen order, and skips empty stages', () => {
    const rows = buildRows([item({ key: 'salt', name: 'Salt', category: 'spice' }), item({ key: 'laks', name: 'Laks', category: 'fish' }), item({ key: 'løg', name: 'Løg', category: 'vegetable' })], true)
    expect(haveStages(rows).map((s) => [s.stage, s.rows.map((r) => r.name)])).toEqual([['freezer', ['Laks']], ['fresh', ['Løg']], ['pantry', ['Salt']]])
    expect(haveStages(buildRows([item({ key: 'salt', name: 'Salt', category: 'spice' })], true)).map((s) => s.stage)).toEqual(['pantry'])
  })
})

describe('freezerPlans', () => {
  it('names the plans that need the row as freezable meat or fish', () => {
    const [row] = buildRows([item({ key: 'laks', plan_id: 'A' }), item({ key: 'laks', plan_id: 'B' })], true)
    expect(freezerPlans(row, { A: [laks], B: [laks] })).toEqual(['A', 'B'])
    expect(freezerPlans(row, { A: [laks], B: [] })).toEqual(['A'])
  })
  it('leaves frozen vegetables and bread out of the plan freezer choice', () => {
    const [row] = buildRows([item({ key: 'ærter', category: 'frozen' })], true)
    expect(freezerPlans(row, { P: [laks] })).toEqual([])
  })
  it('goes by the row itself while the plan\'s ingredients are still loading', () => {
    const [meat] = buildRows([item({ key: 'hakket oksekød', category: 'meat' })], true)
    const [peas] = buildRows([item({ key: 'ærter', category: 'frozen' })], true)
    expect(freezerPlans(meat, {})).toEqual(['P'])
    expect(freezerPlans(peas, {})).toEqual([])
    expect(freezerChanges([meat], true, [plan('P')], {}).get('P')).toEqual(['hakket oksekød'])
  })
})

describe('toggleFreezer', () => {
  it('adds and removes one key and keeps the rest', () => {
    expect(toggleFreezer(['kylling'], 'laks', true)).toEqual(['kylling', 'laks'])
    expect(toggleFreezer(['kylling', 'laks'], 'laks', false)).toEqual(['kylling'])
    expect(toggleFreezer(['laks'], 'laks', true)).toEqual(['laks'])
  })
})

describe('freezerHave', () => {
  it('marks what is taken from the freezer as had, and puts what is put back on the list', () => {
    const fresh = item({ key: 'laks', pending: false })
    const had = item({ key: 'kylling', pending: false, have_at: '2026-12-06T11:00:00Z' })
    const r = freezerHave([fresh, had], 'P', ['kylling'], ['laks'])
    expect(r.have.map((i) => i.key)).toEqual(['laks'])
    expect(r.need.map((i) => i.key)).toEqual(['kylling'])
  })
  it('leaves bought rows, other plans and unchanged keys alone', () => {
    const bought = item({ key: 'laks', checked_at: '2026-12-06T11:00:00Z' })
    const other = item({ key: 'laks', plan_id: 'Q' })
    const kept = item({ key: 'kylling', have_at: '2026-12-06T11:00:00Z' })
    expect(freezerHave([bought, other, kept], 'P', ['kylling'], ['kylling', 'laks'])).toEqual({ have: [], need: [] })
  })
})

describe('items had from the freezer', () => {
  const line: PlanLine = { plan_id: 'P', plan_date: '2026-12-07', recipe_id: null, key: 'laks', name: 'Laks', category: 'fish', qty: 4, unit: null, amount_text: null, note: null }
  it('stay had and off the list when the plan feed runs again', () => {
    const had = item({ key: 'laks', name: 'Laks', category: 'fish', qty: 4, plan_date: '2026-12-07', pending: false, have_at: '2026-12-06T11:00:00Z' })
    expect(reconcile('P', [line], [had])).toEqual({ insert: [], update: [], remove: [] })
  })
})

describe('freezerChosen', () => {
  it('shows the card once something was chosen', () => {
    expect(freezerChosen(plan('P', ['laks']), [laks], [item({ key: 'laks' })])).toBe(true)
  })
  it('shows the card once the review released the items, even with nothing chosen', () => {
    expect(freezerChosen(plan('P'), [laks], [item({ key: 'laks', pending: false })])).toBe(true)
  })
  it('hides the card before the review', () => {
    expect(freezerChosen(plan('P'), [laks], [item({ key: 'laks' })])).toBe(false)
    expect(freezerChosen(plan('P'), [laks], [])).toBe(false)
  })
  it('hides the card when nothing can come from the freezer', () => {
    expect(freezerChosen(plan('P', ['laks']), [], [item({ key: 'laks', pending: false })])).toBe(false)
  })
})

describe('stageGroups', () => {
  it('splits Friske varer by where things are kept', () => {
    const rows = buildRows([
      item({ key: 'løg', name: 'Løg', category: 'vegetable' }), item({ key: 'mælk', name: 'Mælk', category: 'dairy' }),
      item({ key: 'feta', name: 'Feta', category: 'cheese' }), item({ key: 'skinke', name: 'Skinke', category: 'meat' }),
    ], true)
    expect(stageGroups('fresh', rows).map((g) => [g.label, g.rows.map((r) => r.name)])).toEqual([['Grønt', ['Løg']], ['Køl', ['Mælk', 'Feta']], ['Kød og fisk', ['Skinke']]])
  })
  it('keeps other stages as one list', () => {
    const rows = buildRows([item({ key: 'ris', category: 'grain' })], true)
    expect(stageGroups('pantry', rows)).toEqual([{ label: null, rows }])
  })
})

describe('dinnerDay', () => {
  const [row] = buildRows([item({ key: 'laks', plan_date: '2026-12-10' }), item({ key: 'laks', plan_date: '2026-12-08', plan_id: 'Q' })], true)
  it('names the first dinner by weekday, or by date across plans', () => {
    expect(dinnerDay(row, false)).toBe('tirsdag')
    expect(dinnerDay(row, true)).toBe('tir 8.')
  })
  it('says nothing for an undated item', () => {
    expect(dinnerDay(buildRows([item({})], true)[0], false)).toBeNull()
  })
})

describe('row amount', () => {
  it('reads fuldkornsrugbrød 4 skiver', () => {
    expect(rowTotal(buildRows([item({ key: 'fuldkornsrugbrød', qty: 4, unit: 'skive' })], true)[0])).toBe('4 skiver')
  })
})

describe('needsDate', () => {
  const spanning = (first: string, last: string): Plan => ({ ...plan('P'), dinners: [{ date: first }, { date: last }] as Plan['dinners'] })
  it('names the weekday alone within one week of one plan', () => {
    expect(needsDate([item({ plan_date: '2026-12-10' })], [spanning('2026-12-07', '2026-12-13')])).toBe(false)
  })
  it('dates the dinner when the plan has the same weekday twice (torsdag 10. and 17.)', () => {
    const items = [item({ key: 'laks', plan_date: '2026-12-17' })]
    expect(needsDate(items, [spanning('2026-12-10', '2026-12-17')])).toBe(true)
    expect(dinnerDay(buildRows(items, true)[0], needsDate(items, [spanning('2026-12-10', '2026-12-17')]))).toBe('tor 17.')
  })
  it('dates the dinner when the items alone span more than a week', () => {
    expect(needsDate([item({ plan_date: '2026-12-10' }), item({ plan_date: '2026-12-17' })], [])).toBe(true)
  })
  it('dates the dinner across plans', () => {
    expect(needsDate([item({ plan_date: '2026-12-10' }), item({ plan_id: 'Q', plan_date: '2026-12-11' })], [])).toBe(true)
  })
})

describe('freezerChanges', () => {
  it('collects every ticked key per plan before saving', () => {
    const rows = buildRows([item({ key: 'laks', name: 'Laks' }), item({ key: 'kylling', name: 'Kylling' }), item({ key: 'ærter', name: 'Ærter', category: 'frozen' })], true)
    const kylling = { key: 'kylling', name: 'kylling' }
    expect([...freezerChanges(rows, true, [plan('P', ['bacon'])], { P: [laks, kylling] })]).toEqual([['P', ['bacon', 'laks', 'kylling']]])
    expect([...freezerChanges(rows, false, [plan('P', ['laks', 'kylling'])], { P: [laks, kylling] })]).toEqual([['P', []]])
  })
})

describe('reviewSummary', () => {
  it('counts what goes on the list and what was had, and names freezer meat and fish to thaw', () => {
    const had = '2026-12-06T11:00:00Z'
    const rows = buildRows([
      item({ key: 'laks', name: 'Laks', have_at: had }), item({ key: 'ærter', name: 'Ærter', category: 'frozen', have_at: had }),
      item({ key: 'løg', name: 'Løg' }), item({ key: 'salt', name: 'Salt', have_at: had }),
    ], true)
    expect(reviewSummary(rows, { P: [laks] })).toEqual({ toList: 1, had: 2, staples: 1, thaw: ['laks'] })
  })
  it('counts as had only what the household ticked, keeping pre-ticked staples apart and leaving kitchen tools out', () => {
    const had = '2026-12-06T11:00:00Z'
    const lines = [
      item({ key: 'løg', name: 'Løg', category: 'vegetable' }), item({ key: 'mælk', name: 'Mælk', category: 'dairy' }),
      item({ key: 'ris', name: 'Ris', category: 'grain' }),
      item({ key: 'salt', name: 'Salt', category: 'spice', have_at: had }), item({ key: 'olie', name: 'Olie', category: 'oil', have_at: had }),
      item({ key: 'stavblender', name: 'Stavblender', category: 'equipment', have_at: had }),
    ]
    const rows = buildRows(lines, true)
    expect(toListCount(rows), 'the banner and the footer start without the pre-ticked lines').toBe(3)
    lines[1].have_at = had
    expect(reviewSummary(buildRows(lines, true), {})).toEqual({ toList: 2, had: 1, staples: 2, thaw: [] })
    lines[3].have_at = null
    expect(reviewSummary(buildRows(lines, true), {}), 'an unticked staple goes on the list').toEqual({ toList: 3, had: 1, staples: 1, thaw: [] })
  })
  it('tells nothing was had when every line arrived pre-ticked', () => {
    const had = '2026-12-06T11:00:00Z'
    const rows = buildRows([item({ key: 'salt', name: 'Salt', have_at: had }), item({ key: 'gryde', name: 'Gryde', category: 'equipment', have_at: had })], true)
    expect(toListCount(rows)).toBe(0)
    expect(reviewSummary(rows, {})).toEqual({ toList: 0, had: 0, staples: 1, thaw: [] })
  })
})

describe('toListCount', () => {
  it('drops as rows are ticked as had, and a merged row counts once', () => {
    const had = '2026-12-06T11:00:00Z'
    const lines = [
      item({ key: 'løg', name: 'Løg', plan_date: '2026-12-07' }), item({ key: 'løg', name: 'Løg', plan_date: '2026-12-08' }),
      item({ key: 'mælk', name: 'Mælk', category: 'dairy' }), item({ key: 'ris', name: 'Ris', category: 'grain' }),
    ]
    expect(toListCount(buildRows(lines, true))).toBe(3)
    lines[2].have_at = had
    expect(toListCount(buildRows(lines, true))).toBe(2)
    lines[0].have_at = had
    expect(toListCount(buildRows(lines, true)), 'a row is had only when all its lines are').toBe(2)
    lines[1].have_at = had
    expect(toListCount(buildRows(lines, true))).toBe(1)
  })
})

describe('store sections apart from food kinds', () => {
  const blank = SHOP_FACTS.find((r) => r.name === 'leverpostej')!
  beforeAll(() => setShopFacts([
    ...SHOP_FACTS.map((r) => (r.name === 'rugbrød' ? { ...r, kind: 'grain', shop_category: 'bread' } : r)),
    { ...blank, name: 'bacon', keeps_chilled: false, kind: 'meat', shop_category: 'chilled' },
    { ...blank, kind: 'meat', shop_category: 'chilled' },
  ]))
  afterAll(() => setShopFacts(SHOP_FACTS))

  it('asks about bacon in the freezer stage although the list shelves it in Køl', () => {
    expect(at('bacon', 'chilled')).toBe('freezer')
    expect(at('leverpostej', 'chilled')).toBe('fresh')
  })
  it('asks about bread shelved in Brød in the freezer stage', () => {
    expect(at('rugbrød', 'bread')).toBe('freezer')
  })
  it('offers bacon from the freezer while the plan is loading', () => {
    const [row] = buildRows([item({ key: 'bacon', name: 'Bacon', category: 'chilled' })], true)
    expect(freezerPlans(row, {})).toEqual(['P'])
  })
})
