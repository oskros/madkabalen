import { describe, expect, it } from 'vitest'
import { appTools, type Db } from '../supabase/functions/chat/apptools'
import { dateLabel } from '../supabase/functions/chat/logic'
import { factsFor, SHOP_FACTS } from './testFixtures'

type Row = Record<string, unknown>

function fakeDb(tables: Record<string, Row[]>, rpc: Record<string, (args: Row) => unknown>): Db {
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = []
    const chain: Record<string, unknown> = {}
    const ret = () => chain
    Object.assign(chain, {
      select: ret, order: ret, limit: ret,
      eq: (col: string, v: unknown) => (tests.push((r) => r[col] === v), chain),
      in: (col: string, v: unknown[]) => (tests.push((r) => v.includes(r[col])), chain),
      is: (col: string, v: unknown) => (tests.push((r) => (r[col] ?? null) === v), chain),
      gte: (col: string, v: string) => (tests.push((r) => String(r[col]) >= v), chain),
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: (tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null }).then(res),
    })
    return chain
  }
  return { from, rpc: async (fn: string, args: Row = {}) => ({ data: rpc[fn]?.(args) ?? [], error: null }) } as unknown as Db
}

const PLAN = '04b04251-c42f-42e9-aee1-9ac0b60eaa5f'
const LIST = 'l1'
const RECIPES: Record<string, string> = {
  'wraps-med-grillet-halloumi-mango-og-chiliolie': 'Wraps med grillet halloumi, mango og chiliolie',
  'ribbensteg-med-rtepur-og-stegte-kartofler': 'Ribbensteg med ærtepuré og stegte kartofler',
  'bagt-laks-med-gremolatacrumble': 'Bagt laks med gremolatacrumble',
  'babyspinat-med-kik-rter-og-tahindressing': 'Babyspinat med kikærter og tahindressing',
  'burger-med-gedeost-og-rtepesto': 'Burger med gedeost og ærtepesto',
  'ovnbagt-ggekage-med-broccoli-r-dl-g-tomat-og-cheddar-4-pers': 'Ovnbagt æggekage med broccoli, rødløg, tomat og cheddar',
  'vegetarisk-paprikagryde-med-linser': 'Vegetarisk paprikagryde med linser',
}
const [WRAPS, RIBS, LAKS, SPINAT, BURGER, KAGE, GRYDE] = Object.keys(RECIPES)

/** The plan after the days were moved: nothing on 8 Dec, the laks on 9 Dec and the burger on 10 Dec. */
const SLOTS = [
  { plan_id: PLAN, date: '2026-12-06', main_id: WRAPS, side_id: null },
  { plan_id: PLAN, date: '2026-12-07', main_id: RIBS, side_id: null },
  { plan_id: PLAN, date: '2026-12-09', main_id: LAKS, side_id: SPINAT },
  { plan_id: PLAN, date: '2026-12-10', main_id: BURGER, side_id: null },
  { plan_id: PLAN, date: '2026-12-11', main_id: KAGE, side_id: null },
  { plan_id: PLAN, date: '2026-12-12', main_id: GRYDE, side_id: null },
]

const line = (recipe_id: string, raw: string, name: string) => ({ recipe_id, raw, name, shop: factsFor(name) })
const LINES = [
  line(WRAPS, '1 citron', 'citron'),
  line(RIBS, '300 g frosne ærter', 'ærter'),
  line(LAKS, '4 laksefileter', 'laks'),
  line(LAKS, 'revet skal af 1 citron', 'citronskal'),
  line(LAKS, '2 skalotteløg', 'skalotteløg'),
  line(SPINAT, '100 g babyspinat', 'babyspinat'),
  line(BURGER, '4 burgerboller', 'burgerbolle'),
  line(BURGER, '150 g gedeost', 'gedeost'),
  line(BURGER, '200 g ærter', 'ærter'),
  line(BURGER, '1 bundt dild', 'dild'),
  line(KAGE, '1 broccoli', 'broccoli'),
  line(GRYDE, '200 g røde linser', 'røde linser'),
]

/** List rows as the list was built on 6 Dec, before the days moved: dates a day early and no recipe. */
const item = (name: string, key: string, plan_date: string) => ({
  id: key, list_id: LIST, name, key, qty: null, unit: null, amount_text: null, checked_at: '2026-12-07T08:46:07Z', have_at: null, pending: false,
  plan_id: PLAN, plan_date, recipe_id: null, cleared_at: null,
})

function tools(items: Row[] = [item('Dild', 'dild', '2026-12-09'), item('Citroner', 'citron', '2026-12-06'), item('Burgerboller', 'burgerbolle', '2026-12-09')]) {
  const db = fakeDb(
    {
      plan_slots: SLOTS,
      list_items: items,
      shopping_lists: [{ id: LIST, name: 'Indkøb', kind: 'dagligvarer', is_default: true, private: false, deleted_at: null }],
      ingredients: [{ name: 'burgerbolle', list_name: 'burgerboller' }, { name: 'citron', list_name: 'citroner' }],
      ingredient_shopping: SHOP_FACTS,
    },
    {
      grocery_items: (a) => (a.p_plan_id === PLAN ? LINES : []),
      recipe_cards: (a) => (a.p_ids as string[]).map((id) => ({ id, name: RECIPES[id] })),
    },
  )
  return appTools({
    db, userId: 'u1', householdId: 'h1', openListId: null, found: new Map(), hiddenIds: async () => new Set(), asked: 'Hvad var det dild skulle bruges til i min nuværende madplan',
    household: { dinner_time: '18:00', adults: 2, child_ages: [], frozen_fish: false, avoid_groups: [], avoid: [], allergies: [] }, offSources: [],
    now: () => '2026-12-09T21:04:33Z',
  })
}

describe('Sous finds what an item is for', () => {
  it('answers dild with the burger on Thursday 10 Dec, not the date the list was built with', async () => {
    const r = await tools().run('item_dishes', { item: 'dild' })
    expect(r.error).toBe(false)
    expect(r.text).toContain(`- ${dateLabel('2026-12-10')}: Burger med gedeost og ærtepesto (hovedret, id ${BURGER}): 1 bundt dild`)
    expect(r.text).not.toContain('Bagt laks')
    expect(r.text).not.toContain(dateLabel('2026-12-09'))
  })

  it('names every dinner an item is for', async () => {
    const r = await tools().run('item_dishes', { item: 'Ærter' })
    expect(r.text).toContain(`${dateLabel('2026-12-07')}: Ribbensteg med ærtepuré og stegte kartofler`)
    expect(r.text).toContain(`${dateLabel('2026-12-10')}: Burger med gedeost og ærtepesto`)
  })

  it('finds an item by its name on the list, also when recipes ask for part of it', async () => {
    const lemon = await tools().run('item_dishes', { item: 'Citroner' })
    expect(lemon.text).toContain('Wraps med grillet halloumi')
    expect(lemon.text).toContain('Bagt laks med gremolatacrumble (hovedret, id bagt-laks-med-gremolatacrumble): revet skal af 1 citron')
    expect((await tools([]).run('item_dishes', { item: 'burgerboller' })).text).toContain('Burger med gedeost og ærtepesto')
  })

  it('says so when no dinner on the plan uses the item', async () => {
    const r = await tools().run('item_dishes', { item: 'koriander' })
    expect(r.text).toMatch(/^Ingen ret på madplanen .* bruger "koriander"\. Sig det til brugeren, og gæt ikke\.$/)
  })

  it('reads a plan item on the list with the dinner it is for now', async () => {
    const linked = { ...item('Dild', 'dild', '2026-12-09'), recipe_id: BURGER }
    const gone = { ...item('Agurk', 'agurk', '2026-12-09'), recipe_id: 'tacos' }
    const r = await tools([linked, gone]).run('read_list', {})
    expect(r.text).toContain(`Dild | - | købt | Burger med gedeost og ærtepesto ${dateLabel('2026-12-10')}`)
    expect(r.text).toContain('Agurk | - | købt | -')
  })
})
