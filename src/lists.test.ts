import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'
import { buildRows, guessByStore, onList, parseInput, partsText, planLines, reconcile, release, sections, totalOf, type ListItem, type PlanLine } from './lists'

function item(over: Partial<ListItem>): ListItem {
  return {
    id: crypto.randomUUID(), list_id: 'L', name: 'Mælk', qty: null, unit: null, amount_text: null, note: null, key: 'mælk',
    category: 'dairy', position: 0, checked_at: null, checked_by: null, added_by: 'me', created_at: '2026-12-06T10:00:00Z',
    plan_id: null, plan_day: null, recipe_id: null, cleared_at: null, pending: false, have_at: null, ...over,
  }
}

describe('parseInput', () => {
  it.each([
    ['2 l mælk', { name: 'Mælk', qty: 2, unit: 'l' }],
    ['mælk 2 l', { name: 'Mælk', qty: 2, unit: 'l' }],
    ['500 g hakket oksekød', { name: 'Hakket oksekød', qty: 500, unit: 'g' }],
    ['1,5 kg kartofler', { name: 'Kartofler', qty: 1.5, unit: 'kg' }],
    ['3 avocadoer', { name: 'Avocadoer', qty: 3, unit: null }],
    ['agurk x2', { name: 'Agurk', qty: 2, unit: null }],
    ['opvasketabs', { name: 'Opvasketabs', qty: null, unit: null }],
    ['skruer 4x40', { name: 'Skruer 4x40', qty: null, unit: null }],
    ['½ l fløde', { name: 'Fløde', qty: 0.5, unit: 'l' }],
  ])('%s', (text, want) => {
    expect(parseInput(text)).toEqual(want)
  })
})

describe('guessByStore', () => {
  it('treats grocery list names as store lists', () => {
    expect(guessByStore('Indkøb')).toBe(true)
    expect(guessByStore('Indkøb til hus')).toBe(true)
    expect(guessByStore('Netto')).toBe(true)
  })
  it('treats other lists as plain lists', () => {
    expect(guessByStore('Ønsker Ida')).toBe(false)
    expect(guessByStore('Indhold i fryseren')).toBe(false)
    expect(guessByStore('Date ideer')).toBe(false)
  })
})

describe('rows', () => {
  it('shows the same thing from a person and the plan as one row with its parts', () => {
    const rows = buildRows([
      item({ qty: 1, unit: 'l' }),
      item({ qty: 5, unit: 'dl', plan_id: 'P', plan_day: 4, recipe_id: 'pandekager' }),
    ], true)
    expect(rows).toHaveLength(1)
    expect(rows[0].parts).toHaveLength(2)
    expect(rows[0].parts[0].plan_id).toBeNull()
  })
  it('adds amounts with the same unit and lists the rest', () => {
    expect(totalOf([item({ qty: 1, unit: 'l' }), item({ qty: 0.5, unit: 'l' })])).toBe('1½ l')
    expect(totalOf([item({ qty: 1, unit: 'l' }), item({ qty: 5, unit: 'dl' })])).toBe('1½ l')
    expect(totalOf([item({ qty: 0.5, unit: 'kg' }), item({ qty: 400, unit: 'g' })])).toBe('900 g')
    expect(totalOf([item({ qty: null }), item({ amount_text: '1 pose + 200 g' })])).toBe('1 pose + 200 g')
  })
  it('keeps a bought row apart from an open one', () => {
    const rows = buildRows([item({ checked_at: '2026-12-06T11:00:00Z' }), item({})], true)
    expect(rows).toHaveLength(2)
  })
  it('sends plan staples to Har du nok af, but not when someone asked for them', () => {
    const plan = { plan_id: 'P', plan_day: 1 }
    const rows = buildRows([
      item({ name: 'Salt', key: 'salt', category: 'spice', ...plan }),
      item({ name: 'Olivenolie', key: 'olivenolie', category: 'oil' }),
      item({ name: 'Husholdningssnor', key: 'husholdningssnor', category: 'equipment', ...plan }),
    ], true)
    const s = sections(rows, {})
    expect(s.map((x) => x.id)).toEqual(['pantry', 'pantry-check', 'tools-check'])
  })
})

describe('reconcile', () => {
  const line = (over: Partial<PlanLine>): PlanLine => ({
    plan_id: 'P', plan_day: 1, key: 'mælk', name: 'Mælk', category: 'dairy', qty: 5, unit: 'dl', amount_text: null, note: 'dag 1: Pandekager', ...over,
  })
  const planned = (over: Partial<ListItem>) => item({ plan_id: 'P', plan_day: 1, qty: 5, unit: 'dl', note: 'dag 1: Pandekager', ...over })
  it('adds what the plan needs', () => {
    expect(reconcile('P', [line({})], []).insert).toHaveLength(1)
  })
  it('keeps one row per ingredient for the whole week', () => {
    const r = reconcile('P', [line({ plan_day: 1, qty: 1, unit: 'l', note: 'dag 1 og 4: Pandekager, Grød' })], [planned({})])
    expect(r.insert).toHaveLength(0)
    expect(r.update).toEqual([{ id: expect.any(String), patch: { qty: 1, unit: 'l', amount_text: null, note: 'dag 1 og 4: Pandekager, Grød', plan_day: 1 } }])
  })
  it('removes what a swapped dish no longer needs, unless it was bought', () => {
    const open = planned({ key: 'fløde' })
    const bought = planned({ key: 'smør', checked_at: '2026-12-06T11:00:00Z' })
    expect(reconcile('P', [], [open, bought]).remove).toEqual([open.id])
  })
  it('updates amounts when the household grows', () => {
    const have = planned({})
    expect(reconcile('P', [line({ qty: 7 })], [have]).update).toEqual([{ id: have.id, patch: { qty: 7, unit: 'dl', amount_text: null, note: 'dag 1: Pandekager', plan_day: 1 } }])
  })
  it('does not bring back something cleared from the list', () => {
    expect(reconcile('P', [line({})], [planned({ cleared_at: '2026-12-06T12:00:00Z' })]).insert).toHaveLength(0)
  })
  it('leaves items typed by a person alone', () => {
    expect(reconcile('P', [], [item({})]).remove).toHaveLength(0)
  })
  it('brings new plan items in waiting for the pantry check, staples already marked as had', () => {
    const r = reconcile('P', [line({}), line({ key: 'salt', name: 'Salt', category: 'spice' }), line({ key: 'bagepapir', category: 'equipment' })], [])
    expect(r.insert.map((i) => [i.key, i.have])).toEqual([['mælk', false], ['salt', true], ['bagepapir', true]])
  })
  it('does not ask again about something the household has', () => {
    const r = reconcile('P', [line({})], [planned({ have_at: '2026-12-06T12:00:00Z' })])
    expect(r.insert).toHaveLength(0)
    expect(r.remove).toHaveLength(0)
  })
  it('only brings the new dish when a dish is swapped', () => {
    const r = reconcile('P', [line({}), line({ plan_day: 2, key: 'fløde' })], [planned({})])
    expect(r.insert.map((i) => i.key)).toEqual(['fløde'])
    expect(r.update).toHaveLength(0)
  })
  it('drops a waiting item when the plan no longer needs it', () => {
    const waiting = planned({ key: 'fløde', pending: true })
    expect(reconcile('P', [], [waiting]).remove).toEqual([waiting.id])
  })
})

describe('release', () => {
  it('keeps accepted, bought and had rows when the plan is unlocked, and drops what is still waiting', () => {
    const accepted = item({ plan_id: 'P', plan_day: 1 })
    const waiting = item({ plan_id: 'P', plan_day: 2, key: 'fløde', pending: true })
    const waitingHad = item({ plan_id: 'P', plan_day: 2, key: 'salt', pending: true, have_at: '2026-12-06T11:00:00Z' })
    const bought = item({ plan_id: 'P', plan_day: 1, key: 'smør', checked_at: '2026-12-06T11:00:00Z' })
    const typed = item({ pending: false })
    const other = item({ plan_id: 'Q', plan_day: 1, pending: true })
    expect(release('P', [accepted, waiting, waitingHad, bought, typed, other])).toEqual([waiting.id])
  })
})

describe('onList', () => {
  it('hides waiting, had and cleared items', () => {
    expect(onList(item({}))).toBe(true)
    expect(onList(item({ pending: true }))).toBe(false)
    expect(onList(item({ have_at: '2026-12-06T11:00:00Z' }))).toBe(false)
    expect(onList(item({ cleared_at: '2026-12-06T11:00:00Z' }))).toBe(false)
  })
})

describe('partsText', () => {
  const label = (p: ListItem) => (p.plan_id ? 'dag 4: Pandekager' : 'dig')
  it('names who added a single item', () => {
    expect(partsText([item({ qty: 1, unit: 'l' })], label)).toBe('dig')
  })
  it('shows each part with its amount when merged', () => {
    const parts = [item({ qty: 1, unit: 'l' }), item({ qty: 5, unit: 'dl', plan_id: 'P', plan_day: 4 })]
    expect(partsText(parts, label)).toBe('1 l (dig) + 5 dl (dag 4: Pandekager)')
  })
})

describe('planLines', () => {
  const dishOf = new Map([[1, 'Paneret torsk'], [2, 'Quinoasalat'], [5, 'Grønne deller']])
  const line = (recipe_id: string, i: number, raw: string, name: string, category = 'vegetable'): Line => ({
    recipe_id, ingredient_index: i, raw, name, category, parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
  })
  const week = (lines: Line[]) => planLines('P', buildList(lines, 4, new Map([['a', 1], ['b', 5], ['c', 2]])), dishOf)
  it('makes one line per ingredient for the week, labelled with its days and dishes', () => {
    const [l] = week([line('a', 0, '2 løg', 'løg'), line('b', 0, '1 løg', 'løg')])
    expect(l).toMatchObject({ plan_day: 1, key: 'løg', name: 'Løg', qty: 3, unit: null, amount_text: null, note: 'dag 1 og 5: Paneret torsk, Grønne deller' })
  })
  it('buys a spoonful of dill and a few stems as part of one bundle', () => {
    const [dill] = week([line('a', 0, '1 spsk hakket dild', 'dild'), line('b', 0, '4 stilke dild', 'dild')])
    expect(dill).toMatchObject({ qty: 0.5, unit: 'bundt', amount_text: null })
    const [basil] = week([line('a', 0, '1 tsk hakket basilikum', 'basilikum'), line('b', 0, '5 blade basilikum', 'basilikum')])
    expect(basil).toMatchObject({ qty: 0.5, unit: 'bundt' })
  })
  it('keeps the week total for tins as text', () => {
    const [t] = week([line('a', 0, '400 g hakkede tomater', 'hakkede tomater', 'preserved'), line('b', 0, '1 dåse hakkede tomater', 'hakkede tomater', 'preserved')])
    expect(t.qty).toBeNull()
    expect(t.amount_text).toMatch(/^2 dåser/)
  })
  it('keeps the recipe words for vague items', () => {
    const [l] = week([line('c', 0, 'krydderurter efter eget valg', 'krydderurter')])
    expect(l.note).toBe('dag 2: Quinoasalat · krydderurter efter eget valg')
    expect(l.amount_text).toBeNull()
  })
})
