import { describe, expect, it } from 'vitest'
import * as adjust from './adjust'
import type { Plan } from './api'
import { buildList, type Line } from './grocery'
import { dinnerDates, dishNames, recipeDays } from './planFeed'
import { planLines, reconcile, type ListItem } from './shoppingLists'
import { dinner, dish, line, listItem, plan } from './testFixtures'
import type { Dinner } from './types'

const TODAY = '2026-12-06'
const BOUGHT = '2026-12-06T12:00:00Z'

const wraps = dish('wraps', { name: 'Wraps med grillet halloumi' })
const ribs = dish('ribbensteg', { name: 'Ribbensteg med ærtepuré' })
const laks = dish('laks', { name: 'Bagt laks med gremolatacrumble' })
const spinat = dish('babyspinat', { name: 'Babyspinat med kikærter og tahindressing' })
const burger = dish('burger', { name: 'Burger med gedeost og ærtepesto' })
const kage = dish('aeggekage', { name: 'Ovnbagt æggekage med broccoli' })
const gryde = dish('paprikagryde', { name: 'Vegetarisk paprikagryde med linser' })
const tacos = dish('tacos', { name: 'Tacos' })

const ing = (recipe: string, i: number, raw: string, name: string): Line => line(recipe, i, raw, { name, category: 'vegetable' })
const LINES: Line[] = [
  ing('wraps', 0, '1 citron', 'citron'),
  ing('ribbensteg', 0, '200 g ærter', 'ærter'),
  ing('laks', 0, '4 laksefileter', 'laks'),
  ing('laks', 1, '50 g parmesan', 'parmesan'),
  ing('laks', 2, '2 spsk citronsaft', 'citronsaft'),
  ing('laks', 3, '1 tsk olivenolie', 'olivenolie'),
  ing('babyspinat', 0, '100 g babyspinat', 'babyspinat'),
  ing('babyspinat', 1, '2 spsk olivenolie', 'olivenolie'),
  ing('burger', 0, '1 bundt dild', 'dild'),
  ing('burger', 1, '1 agurk', 'agurk'),
  ing('burger', 2, '150 g ærter', 'ærter'),
  ing('aeggekage', 0, '1 broccoli', 'broccoli'),
  ing('paprikagryde', 0, '200 g røde linser', 'røde linser'),
  ing('tacos', 0, '8 tortillas', 'tortillas'),
]

/** The plan as it was when the list was built on 6 Dec. */
const built = (): Plan => plan('P', [
  dinner('2026-12-06', null, { main: wraps }),
  dinner('2026-12-07', null, { main: ribs }),
  dinner('2026-12-08', null, { main: laks, side: spinat }),
  dinner('2026-12-09', null, { main: burger }),
  dinner('2026-12-10', null, { main: kage }),
  dinner('2026-12-11', null, { main: gryde }),
], 'locked')

/** What the app's plan feed does with the plan as it is now. */
function feed(p: Plan, items: ListItem[], today = TODAY): ListItem[] {
  const wanted = planLines('P', buildList(LINES, 4, recipeDays(p.dinners)), dishNames(p.dinners), dinnerDates(p.dinners), today)
  const r = reconcile('P', wanted, items)
  const patched = items.filter((i) => !r.remove.includes(i.id)).map((i) => ({ ...i, ...r.update.find((u) => u.id === i.id)?.patch }))
  return [...patched, ...r.insert.map(({ have, ...l }) => listItem({ ...l, have_at: have ? BOUGHT : null }))]
}

/** The list after shopping: everything for the first days bought, the rest still to buy. */
function shopped(): ListItem[] {
  return feed(built(), []).map((i) => (['dild', 'agurk', 'laks', 'parmesan', 'babyspinat', 'ærter'].includes(i.key) ? { ...i, checked_at: BOUGHT } : i))
}

/** Unlock, change, lock again: each lock feeds the list. */
function change(items: ListItem[], edit: (draft: Plan) => Dinner[] | adjust.Adjusted): { plan: Plan; items: ListItem[] } {
  const draft = { ...built(), status: 'draft' as const }
  const r = edit(draft)
  const dinners = Array.isArray(r) ? r : 'refused' in r ? (() => { throw new Error(r.refused) })() : r.dinners
  const locked = { ...draft, dinners, status: 'locked' as const }
  return { plan: locked, items: feed(locked, items) }
}

const link = (items: ListItem[], key: string) => {
  const i = items.find((x) => x.key === key)!
  return { plan_date: i.plan_date, recipe_id: i.recipe_id, note: i.note }
}

describe('the list follows plan changes', () => {
  it('links each plan item to the recipe and date that need it', () => {
    const items = feed(built(), [])
    expect(link(items, 'dild')).toEqual({ plan_date: '2026-12-09', recipe_id: 'burger', note: 'ons 9.: Burger med gedeost og ærtepesto' })
    expect(link(items, 'babyspinat')).toMatchObject({ plan_date: '2026-12-08', recipe_id: 'babyspinat' })
  })

  it('gives an item several dinners need to the first of them, and keeps the others in its note', () => {
    const items = feed(built(), [])
    expect(link(items, 'ærter')).toEqual({ plan_date: '2026-12-07', recipe_id: 'ribbensteg', note: 'man 7. og ons 9.: Ribbensteg med ærtepuré, Burger med gedeost og ærtepesto' })
    expect(link(items, 'citron')).toMatchObject({ plan_date: '2026-12-06', recipe_id: 'wraps' })
  })

  it('gives a shared item to the next dinner still to come, or the last one when all are past', () => {
    const note = 'man 7. og ons 9.: Ribbensteg med ærtepuré, Burger med gedeost og ærtepesto'
    expect(link(feed(built(), [], '2026-12-08'), 'ærter')).toEqual({ plan_date: '2026-12-09', recipe_id: 'burger', note })
    expect(link(feed(built(), [], '2026-12-09'), 'ærter')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'burger' })
    expect(link(feed(built(), [], '2026-12-12'), 'ærter')).toEqual({ plan_date: '2026-12-09', recipe_id: 'burger', note })
    expect(link(feed(built(), [], '2026-12-12'), 'olivenolie')).toMatchObject({ plan_date: '2026-12-08', recipe_id: 'laks' })
    const bought = feed(built(), []).map((i) => (i.key === 'ærter' ? { ...i, checked_at: BOUGHT } : i))
    expect(link(feed(built(), bought, '2026-12-08'), 'ærter')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'burger' })
  })

  it('names the main dish when the main and the side of one dinner both need an item', () => {
    expect(link(feed(built(), []), 'olivenolie')).toMatchObject({ plan_date: '2026-12-08', recipe_id: 'laks' })
  })

  it('moves bought items along when the following days are pushed', () => {
    const { items } = change(shopped(), (p) => adjust.pushDinners([p], p, '2026-12-08', TODAY))
    expect(link(items, 'dild')).toEqual({ plan_date: '2026-12-10', recipe_id: 'burger', note: 'tor 10.: Burger med gedeost og ærtepesto' })
    expect(link(items, 'agurk')).toMatchObject({ plan_date: '2026-12-10', recipe_id: 'burger' })
    expect(link(items, 'laks')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'laks' })
    expect(link(items, 'babyspinat')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'babyspinat' })
    expect(link(items, 'broccoli')).toMatchObject({ plan_date: '2026-12-11', recipe_id: 'aeggekage' })
    expect(items.find((i) => i.key === 'dild')!.checked_at).toBe(BOUGHT)
  })

  it('moves bought items along when a missed dinner is pushed to today', () => {
    const { items } = change(shopped(), (p) => {
      const r = adjust.pushMissed([p], p, '2026-12-08', '2026-12-09', '2026-12-09')
      return 'refused' in r ? r : r.changes[0].dinners
    })
    expect(link(items, 'laks')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'laks' })
    expect(link(items, 'babyspinat')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'babyspinat' })
    expect(link(items, 'dild')).toMatchObject({ plan_date: '2026-12-10', recipe_id: 'burger' })
    expect(items.find((i) => i.key === 'laks')!.checked_at).toBe(BOUGHT)
  })

  it('moves bought items along when a dinner moves to a free day', () => {
    const { items } = change(shopped(), (p) => adjust.moveDinner([p], p, '2026-12-09', '2026-12-12', TODAY))
    expect(link(items, 'dild')).toMatchObject({ plan_date: '2026-12-12', recipe_id: 'burger', note: 'lør 12.: Burger med gedeost og ærtepesto' })
  })

  it('swaps the dates when a dinner moves onto another', () => {
    const { items } = change(shopped(), (p) => adjust.moveDinner([p], p, '2026-12-08', '2026-12-09', TODAY))
    expect(link(items, 'dild')).toMatchObject({ plan_date: '2026-12-08', recipe_id: 'burger' })
    expect(link(items, 'laks')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'laks' })
  })

  it('follows a dinner dragged onto another day', () => {
    const { items } = change(shopped(), (p) => adjust.reorderDinners([p], p, '2026-12-11', '2026-12-08', TODAY))
    expect(link(items, 'røde linser')).toMatchObject({ plan_date: '2026-12-08', recipe_id: 'paprikagryde' })
    expect(link(items, 'laks')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'laks' })
    expect(link(items, 'dild')).toMatchObject({ plan_date: '2026-12-10', recipe_id: 'burger' })
  })

  it('follows the dinners when a free evening is closed', () => {
    const pushed = change(shopped(), (p) => adjust.pushDinners([p], p, '2026-12-08', TODAY))
    const draft = { ...pushed.plan, status: 'draft' as const }
    const closed = adjust.closeGap(draft, '2026-12-08', TODAY)
    if ('refused' in closed) throw new Error(closed.refused)
    const items = feed({ ...draft, dinners: closed.dinners, status: 'locked' }, pushed.items)
    expect(link(items, 'dild')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'burger' })
  })

  it('keeps every link when a day is added', () => {
    const before = shopped()
    const { items } = change(before, (p) => adjust.addDaysAfter([p], p, 1, TODAY))
    expect(items.map((i) => link(items, i.key))).toEqual(before.map((i) => link(before, i.key)))
  })

  it('hands a shared item to the next dinner when the first is removed, and unlinks a bought item no dinner needs', () => {
    const { items } = change(shopped(), (p) => adjust.removeDinner(p, '2026-12-07'))
    expect(link(items, 'ærter')).toEqual({ plan_date: '2026-12-09', recipe_id: 'burger', note: 'ons 9.: Burger med gedeost og ærtepesto' })
    const gone = change(shopped(), (p) => adjust.removeDinner(p, '2026-12-09')).items
    expect(link(gone, 'dild')).toEqual({ plan_date: null, recipe_id: null, note: null })
    expect(gone.find((i) => i.key === 'dild')!.checked_at).toBe(BOUGHT)
  })

  it('follows a dish swapped in the app or by Sous', () => {
    const { items } = change(shopped(), (p) => p.dinners.map((s) => (s.date === '2026-12-09' ? { ...s, main: tacos } : s)))
    expect(link(items, 'tortillas')).toMatchObject({ plan_date: '2026-12-09', recipe_id: 'tacos' })
    expect(link(items, 'dild')).toEqual({ plan_date: null, recipe_id: null, note: null })
    expect(link(items, 'ærter')).toEqual({ plan_date: '2026-12-07', recipe_id: 'ribbensteg', note: 'man 7.: Ribbensteg med ærtepuré' })
  })

  it('leaves a bought amount as it was', () => {
    const items = shopped().map((i) => (i.key === 'dild' ? { ...i, qty: 2 } : i))
    const after = change(items, (p) => adjust.pushDinners([p], p, '2026-12-08', TODAY)).items
    expect(after.find((i) => i.key === 'dild')).toMatchObject({ qty: 2, plan_date: '2026-12-10' })
  })
})
