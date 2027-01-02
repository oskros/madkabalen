import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'
import { blocks, buildRows, cleanOrder, groupChoices, isDefaultOrder, movableZones, movedCategory, orderOf, sections, zoneOrder, hasAvatarSlot, rowAvatar, STORE_GROUPS, defaultGroupBy, sameKindLists, dinnerSections, groupOptions, isOptionalRow, canChangePrivacy, kindRules, listGrouping, listKind, openSections, listSummary, listView, keepApartPatches, mergePatches, newList, revertPatches, onList, parseInput, partsText, planPendingCount, planLines, reconcile, releasePending, rowTotal, splitPatches, totalOf, type ListItem, type PlanLine, type ShoppingList } from './shoppingLists'
import { line as baseLine, listItem } from './testFixtures'

const item = listItem

describe('parseInput', () => {
  it.each([
    ['2 l mælk', { name: 'mælk', qty: 2, unit: 'l' }],
    ['mælk 2 l', { name: 'mælk', qty: 2, unit: 'l' }],
    ['500 g hakket oksekød', { name: 'hakket oksekød', qty: 500, unit: 'g' }],
    ['1,5 kg kartofler', { name: 'kartofler', qty: 1.5, unit: 'kg' }],
    ['3 avocadoer', { name: 'avocadoer', qty: 3, unit: null }],
    ['agurk x2', { name: 'agurk', qty: 2, unit: null }],
    ['opvasketabs', { name: 'opvasketabs', qty: null, unit: null }],
    ['skruer 4x40', { name: 'skruer 4x40', qty: null, unit: null }],
    ['½ l fløde', { name: 'fløde', qty: 0.5, unit: 'l' }],
    ['2 l Mælk', { name: 'Mælk', qty: 2, unit: 'l' }],
    ['Nutella', { name: 'Nutella', qty: null, unit: null }],
  ])('%s', (text, want) => {
    expect(parseInput(text)).toEqual(want)
  })
})

describe('rows', () => {
  it('shows the same thing from a person and the plan as one row with its parts', () => {
    const rows = buildRows([
      item({ qty: 1, unit: 'l' }),
      item({ qty: 5, unit: 'dl', plan_id: 'P', recipe_id: 'pandekager' }),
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
    expect(totalOf([item({ qty: 1, unit: 'l' }), item({ amount_text: 'evt.' })])).toBe('1 l')
    expect(totalOf([item({ key: 'gulerod', qty: 2, unit: null }), item({ key: 'gulerod', plan_id: 'P', qty: 3, unit: 'stk' })])).toBe('5 stk')
  })
  it('shows a row as optional only when every part of it is', () => {
    const plan = { plan_id: 'P', amount_text: 'evt.' }
    expect(isOptionalRow(buildRows([item(plan), item({ ...plan, plan_id: 'Q' })], true)[0])).toBe(true)
    expect(isOptionalRow(buildRows([item(plan), item({ qty: 1, unit: 'l' })], true)[0])).toBe(false)
    expect(rowTotal(buildRows([item(plan)], true)[0])).toBe('')
  })
  it('keeps a bought row apart from an open one', () => {
    const rows = buildRows([item({ checked_at: '2026-12-06T11:00:00Z' }), item({})], true)
    expect(rows).toHaveLength(2)
  })
})

describe('reconcile', () => {
  const line = (over: Partial<PlanLine>): PlanLine => ({
    plan_id: 'P', plan_date: '2026-12-07', recipe_id: null, key: 'mælk', name: 'Mælk', category: 'dairy', qty: 5, unit: 'dl', amount_text: null, note: 'dag 1: Pandekager', ...over,
  })
  const planned = (over: Partial<ListItem>) => item({ plan_id: 'P', plan_date: '2026-12-07', qty: 5, unit: 'dl', note: 'dag 1: Pandekager', ...over })
  it('adds what the plan needs', () => {
    expect(reconcile('P', [line({})], []).insert).toHaveLength(1)
  })
  it('keeps one row per ingredient for the whole week', () => {
    const r = reconcile('P', [line({ qty: 1, unit: 'l', note: 'dag 1 og 4: Pandekager, Grød' })], [planned({})])
    expect(r.insert).toHaveLength(0)
    expect(r.update).toEqual([{ id: expect.any(String), patch: { qty: 1, unit: 'l', amount_text: null, note: 'dag 1 og 4: Pandekager, Grød', plan_date: '2026-12-07', recipe_id: null } }])
  })
  it('removes what a swapped dish no longer needs, unless it was bought', () => {
    const open = planned({ key: 'fløde' })
    const bought = planned({ key: 'smør', checked_at: '2026-12-06T11:00:00Z' })
    expect(reconcile('P', [], [open, bought]).remove).toEqual([open.id])
  })
  it('updates amounts when the household grows', () => {
    const have = planned({})
    expect(reconcile('P', [line({ qty: 7 })], [have]).update).toEqual([{ id: have.id, patch: { qty: 7, unit: 'dl', amount_text: null } }])
  })
  it('does not bring back something cleared from the list', () => {
    expect(reconcile('P', [line({})], [planned({ cleared_at: '2026-12-06T12:00:00Z' })]).insert).toHaveLength(0)
  })
  it('leaves items typed by a person alone', () => {
    expect(reconcile('P', [], [item({})]).remove).toHaveLength(0)
  })
  it('brings new plan items in waiting for the pantry check, staples already marked as had', () => {
    const r = reconcile('P', [line({}), line({ key: 'salt', name: 'Salt', category: 'spice' }), line({ key: 'bagepapir', category: 'equipment' })], [], new Set(['salt']))
    expect(r.insert.map((i) => [i.key, i.have])).toEqual([['mælk', false], ['salt', true], ['bagepapir', true]])
  })
  it('does not ask again about something the household has', () => {
    const r = reconcile('P', [line({})], [planned({ have_at: '2026-12-06T12:00:00Z' })])
    expect(r.insert).toHaveLength(0)
    expect(r.remove).toHaveLength(0)
  })
  it('only brings the new dish when a dish is swapped', () => {
    const r = reconcile('P', [line({}), line({ key: 'fløde' })], [planned({})])
    expect(r.insert.map((i) => i.key)).toEqual(['fløde'])
    expect(r.update).toHaveLength(0)
  })
  it('drops a waiting item when the plan no longer needs it', () => {
    const waiting = planned({ key: 'fløde', pending: true })
    expect(reconcile('P', [], [waiting]).remove).toEqual([waiting.id])
  })
})

describe('releasePending', () => {
  it('keeps accepted, bought and had rows when the plan is unlocked, and drops what is still waiting', () => {
    const accepted = item({ plan_id: 'P' })
    const waiting = item({ plan_id: 'P', key: 'fløde', pending: true })
    const waitingHad = item({ plan_id: 'P', key: 'salt', pending: true, have_at: '2026-12-06T11:00:00Z' })
    const bought = item({ plan_id: 'P', key: 'smør', checked_at: '2026-12-06T11:00:00Z' })
    const typed = item({ pending: false })
    const other = item({ plan_id: 'Q', pending: true })
    expect(releasePending('P', [accepted, waiting, waitingHad, bought, typed, other])).toEqual({ remove: [waiting.id], keep: [waitingHad.id] })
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
    const parts = [item({ qty: 1, unit: 'l' }), item({ qty: 5, unit: 'dl', plan_id: 'P' })]
    expect(partsText(parts, label)).toBe('1 l (dig) + 5 dl (dag 4: Pandekager)')
  })
})

describe('planLines', () => {
  const dishOf = new Map([[1, 'Paneret torsk'], [2, 'Quinoasalat'], [5, 'Grønne deller']])
  const line = (recipe_id: string, i: number, raw: string, name: string, category = 'vegetable'): Line =>
    baseLine(recipe_id, i, raw, { name, category })
  const dateOf = new Map([[1, '2026-12-07'], [2, '2026-12-08'], [5, '2026-12-11']])
  const week = (lines: Line[]) => planLines('P', buildList(lines, 4, new Map([['a', 1], ['b', 5], ['c', 2]])), dishOf, dateOf, '2026-12-07')
  it('makes one line per ingredient for the week, labelled with its days and dishes', () => {
    const [l] = week([line('a', 0, '2 løg', 'løg'), line('b', 0, '1 løg', 'løg')])
    expect(l).toMatchObject({ plan_date: '2026-12-07', key: 'løg', name: 'løg', qty: 3, unit: null, amount_text: null, note: 'man 7. og fre 11.: Paneret torsk, Grønne deller' })
  })
  it('buys a spoonful of dill and a few stems as part of one bundle', () => {
    const [dill] = week([line('a', 0, '1 spsk hakket dild', 'dild'), line('b', 0, '4 stilke dild', 'dild')])
    expect(dill).toMatchObject({ qty: 1, unit: 'bundt', amount_text: null })
    const [basil] = week([line('a', 0, '1 tsk hakket basilikum', 'basilikum'), line('b', 0, '5 blade basilikum', 'basilikum')])
    expect(basil).toMatchObject({ qty: 1, unit: 'potte' })
  })
  it('keeps the week total for tins as text', () => {
    const [t] = week([line('a', 0, '400 g hakkede tomater', 'hakkede tomater', 'preserved'), line('b', 0, '1 dåse hakkede tomater', 'hakkede tomater', 'preserved')])
    expect(t.qty).toBeNull()
    expect(t.amount_text).toMatch(/^2 dåser/)
  })
  it('marks an item evt. only when every recipe in the plan can do without it and gives no amount', () => {
    expect(week([line('a', 0, 'evt. persille', 'persille'), line('b', 0, 'persille (kan udelades)', 'persille')])[0].amount_text).toBe('evt.')
    expect(week([line('a', 0, 'evt. persille', 'persille'), line('b', 0, 'persille', 'persille')])[0].amount_text).toBeNull()
    expect(week([line('a', 0, 'evt. persille', 'persille'), line('b', 0, '1 bundt persille', 'persille')])[0]).toMatchObject({ qty: 1, unit: 'bundt', amount_text: null })
    expect(week([line('a', 0, '1 tsk chili (kan udelades)', 'chili')])[0]).toMatchObject({ qty: 1, unit: 'tsk', amount_text: null })
    expect(week([line('a', 0, 'salt og peber efter smag', 'salt', 'spice')])[0].amount_text).toBeNull()
  })
  it('keeps the recipe words for vague items', () => {
    const [l] = week([line('c', 0, 'krydderurter efter eget valg', 'krydderurter')])
    expect(l.note).toBe('tir 8.: Quinoasalat · krydderurter efter eget valg')
    expect(l.amount_text).toBeNull()
    expect(week([line('c', 0, 'hakket kød efter eget valg', 'hakket kød', 'meat')])[0].note).toBe('tir 8.: Quinoasalat · hakket kød efter eget valg')
  })
})

describe('families', () => {
  const veg = { category: 'vegetable', plan_id: 'P' }
  const cherry = (over: Partial<ListItem> = {}) => item({ ...veg, name: 'Cherrytomater', key: 'cherrytomat', family: 'tomat', qty: 250, unit: 'g', note: 'dag 2', ...over })
  const beef = (over: Partial<ListItem> = {}) => item({ ...veg, name: 'Bøftomater', key: 'bøftomat', family: 'tomat', qty: 2, unit: null, note: 'dag 4', ...over })
  const onion = () => item({ ...veg, name: 'Rødløg', key: 'rødløg', family: 'løg', qty: 1 })
  const label = (p: ListItem) => p.note ?? ''

  it('puts two varieties of one kind under a heading and leaves a lone variety as a plain row', () => {
    const b = blocks(buildRows([cherry(), beef(), onion(), item({ name: 'Agurk', key: 'agurk', category: 'vegetable' })], true))
    expect(b.map((x) => (x.kind === 'row' ? x.row.name : `${x.label}: ${x.rows.map((r) => r.name).join(', ')}`)))
      .toEqual(['Agurk', 'Rødløg', 'tomater: Bøftomater, Cherrytomater'])
  })

  it('buys the other varieties as the one picked, showing each part', () => {
    const items = [cherry(), beef()]
    const rows = buildRows(items, true)
    const target = rows.find((r) => r.name === 'Cherrytomater')!
    const patches = mergePatches(rows, target)
    expect(patches).toEqual([{ id: items[1].id, patch: { merged_into_key: 'cherrytomat', merged_into_name: 'Cherrytomater' } }])
    const merged = buildRows(items.map((i) => ({ ...i, ...patches.find((p) => p.id === i.id)?.patch })), true)
    expect(merged).toHaveLength(1)
    expect(merged[0].name).toBe('Cherrytomater')
    expect(partsText(merged[0].parts, label)).toBe('250 g (dag 2) + 2 Bøftomater (dag 4)')
    expect(rowTotal(merged[0])).toBe('ca. 750 g')
    expect(blocks(merged)[0]).toMatchObject({ kind: 'family', label: 'tomater' })
  })

  it('counts pieces of the variety picked when it is bought by the piece', () => {
    const items = [cherry(), beef()]
    const rows = buildRows(items, true)
    const patches = mergePatches(rows, rows.find((r) => r.name === 'Bøftomater')!)
    const [merged] = buildRows(items.map((i) => ({ ...i, ...patches.find((p) => p.id === i.id)?.patch })), true)
    expect(rowTotal(merged)).toBe('ca. 3 stk')
  })

  it('adds plain amounts without guessing when the units already match', () => {
    const [merged] = buildRows([cherry(), beef({ qty: 300, unit: 'g', merged_into_key: 'cherrytomat', merged_into_name: 'Cherrytomater' })], true)
    expect(rowTotal(merged)).toBe('550 g')
  })

  it('reads mixed plan amounts when adding up varieties', () => {
    const plain = item({ ...veg, name: 'Tomater', key: 'tomat', family: 'tomat', amount_text: '125 g + 2 stk', merged_into_key: 'cherrytomat', merged_into_name: 'Cherrytomater' })
    const [merged] = buildRows([cherry(), plain], true)
    expect(rowTotal(merged)).toBe('ca. 600 g')
  })

  it('splits a merged row back into its varieties', () => {
    const items = [cherry(), beef({ merged_into_key: 'cherrytomat', merged_into_name: 'Cherrytomater' })]
    expect(splitPatches(buildRows(items, true))).toEqual([{ id: items[1].id, patch: { merged_into_key: null, merged_into_name: null } }])
  })

  it('keeps the merge when the plan changes amounts, and brings a new variety in unmerged', () => {
    const merged = beef({ plan_date: '2026-12-10', merged_into_key: 'cherrytomat', merged_into_name: 'Cherrytomater' })
    const wanted: PlanLine[] = [
      { plan_id: 'P', plan_date: '2026-12-10', recipe_id: null, key: 'bøftomat', name: 'Bøftomater', category: 'vegetable', qty: 3, unit: null, amount_text: null, note: 'dag 4' },
      { plan_id: 'P', plan_date: '2026-12-11', recipe_id: null, key: 'tomat', name: 'Tomater', category: 'vegetable', qty: 4, unit: null, amount_text: null, note: 'dag 5' },
    ]
    const r = reconcile('P', wanted, [merged])
    expect(r.update).toEqual([{ id: merged.id, patch: { qty: 3, unit: null, amount_text: null } }])
    expect(r.insert.map((i) => i.key)).toEqual(['tomat'])
    expect(r.insert[0]).not.toHaveProperty('merged_into_key')
  })
})

describe('listView', () => {
  const list = (over: Partial<ShoppingList>): ShoppingList => ({ id: 'L', name: 'Indkøb', kind: 'andet', group_by: 'varegruppe', position: 0, is_default: false, private: false, deleted_at: null, ...over })
  const home = list({ id: 'home', is_default: true })
  const diy = list({ id: 'diy', name: 'Byggemarked', position: 1 })

  it('opens on the overview when the family has several lists', () => {
    expect(listView([home, diy], undefined, true, 'indkob')).toEqual({ kind: 'overview' })
  })

  it('opens the only list directly, unless the person went back to the overview', () => {
    expect(listView([home], undefined, true, 'indkob')).toEqual({ kind: 'list', list: home })
    expect(listView([home], undefined, true, 'indkob', false)).toEqual({ kind: 'overview' })
    expect(listView([home], 'alle', true, 'indkob')).toEqual({ kind: 'overview' })
  })

  it('opens the list named in the hash', () => {
    expect(listView([home, diy], 'diy', true, 'indkob')).toEqual({ kind: 'list', list: diy })
  })

  it('opens the meal plan list from meal plan links', () => {
    expect(listView([diy, home], 'indkob', true, 'indkob')).toEqual({ kind: 'list', list: home })
  })

  it('says a list is gone instead of opening another one, and waits while lists load', () => {
    expect(listView([home, diy], 'gone', true, 'indkob')).toEqual({ kind: 'missing' })
    expect(listView([home], 'gone', true, 'indkob')).toEqual({ kind: 'missing' })
    expect(listView([home, diy], 'gone', false, 'indkob')).toEqual({ kind: 'loading' })
    expect(listView([], undefined, false, 'indkob')).toEqual({ kind: 'loading' })
  })
})

describe('newList', () => {
  it('makes new lists private to the person creating them by default', () => {
    expect(newList(' Gaver ', 'gaver', 'ingen', true, 'me', 'L', 1000)).toEqual({ id: 'L', name: 'Gaver', kind: 'gaver', group_by: 'ingen', position: 1, is_default: false, private: true, created_by: 'me', deleted_at: null })
  })

  it('leaves the creator to the database until the person is known', () => {
    expect(newList('Gaver', 'gaver', 'ingen', false, null, 'L', 1000)).not.toHaveProperty('created_by')
  })
})

describe('canChangePrivacy', () => {
  const list = (over: Partial<ShoppingList>): ShoppingList => ({ id: 'L', name: 'Gaver', kind: 'andet', group_by: 'varegruppe', position: 0, is_default: false, private: true, created_by: 'me', deleted_at: null, ...over })

  it('lets only the person who made the list change who sees it', () => {
    expect(canChangePrivacy(list({}), 'me')).toBe(true)
    expect(canChangePrivacy(list({ private: false }), 'other')).toBe(false)
    expect(canChangePrivacy(list({ created_by: null }), 'me')).toBe(false)
    expect(canChangePrivacy(list({}), null)).toBe(false)
  })

  it('keeps the meal-plan list shared', () => {
    expect(canChangePrivacy(list({ is_default: true, private: false }), 'me')).toBe(false)
  })
})

describe('listSummary', () => {
  const shop: ShoppingList = { id: 'L', name: 'Indkøb', kind: 'andet', group_by: 'varegruppe', position: 0, is_default: true, private: false, deleted_at: null }
  const gifts: ShoppingList = { id: 'G', name: 'Gaver', kind: 'gaver', group_by: 'ingen', position: 1, is_default: false, private: false, deleted_at: null }

  it('counts what is missing and what the plan added, leaving out bought, cleared and other lists', () => {
    const items = [
      item({ name: 'Mælk', key: 'mælk', checked_at: '2026-12-06T11:00:00Z' }),
      item({ name: 'Æg', key: 'æg' }),
      item({ name: 'Smør', key: 'smør', cleared_at: '2026-12-06T12:00:00Z', checked_at: '2026-12-06T11:00:00Z' }),
      item({ name: 'Løg', key: 'løg', pending: true, plan_id: 'P' }),
      item({ name: 'Skruer', key: 'skruer', list_id: 'other' }),
    ]
    expect(listSummary(items, shop)).toEqual({ left: 1, notes: ['1 ny fra madplanen'], preview: ['Æg'], more: 0, span: null })
  })

  it('leaves pre-ticked staples out of the new count, and still points to the review when only those wait', () => {
    const had = '2026-12-06T11:00:00Z'
    const salt = item({ name: 'Salt', key: 'salt', pending: true, plan_id: 'P', have_at: had })
    expect(listSummary([salt, item({ name: 'Løg', key: 'løg', pending: true, plan_id: 'P' })], shop).notes).toEqual(['1 ny fra madplanen'])
    expect(listSummary([salt], shop).notes).toEqual(['Varer fra madplanen'])
  })

  it('leaves the plan note out when the plan notice above already says it, without falling back to Ingen varer', () => {
    const waiting = item({ name: 'Løg', key: 'løg', pending: true, plan_id: 'P' })
    expect(listSummary([waiting], shop, 5, {}, false).notes).toEqual([])
    expect(listSummary([item({ name: 'Æg', key: 'æg' }), waiting], shop, 5, {}, false)).toMatchObject({ notes: [], preview: ['Æg'] })
  })

  it('previews in the order the list shows, by aisle on a grocery list', () => {
    const items = [
      item({ name: 'Mælk', key: 'mælk', category: 'dairy' }),
      item({ name: 'Gulerødder', key: 'gulerødder', category: 'vegetable' }),
    ]
    expect(listSummary(items, shop).preview).toEqual(['Gulerødder', 'Mælk'])
  })

  it('previews in added order on a list without groups', () => {
    const items = [
      item({ list_id: 'G', name: 'Bog', key: 'bog', position: 2 }),
      item({ list_id: 'G', name: 'Sokker', key: 'sokker', position: 1 }),
    ]
    expect(listSummary(items, gifts)).toEqual({ left: 2, notes: [], preview: ['Sokker', 'Bog'], more: 0, span: null })
  })

  it('stops the preview early so the rest is always more than one', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => item({ list_id: 'G', name: `Ting ${i}`, key: `ting${i}`, position: i }))
    expect(listSummary(many(5), gifts, 5)).toMatchObject({ preview: ['Ting 0', 'Ting 1', 'Ting 2', 'Ting 3', 'Ting 4'], more: 0 })
    expect(listSummary(many(6), gifts, 5)).toMatchObject({ preview: ['Ting 0', 'Ting 1', 'Ting 2', 'Ting 3'], more: 2 })
  })

  it('says everything is bought, or that the list is empty', () => {
    expect(listSummary([item({ list_id: 'G', checked_at: '2026-12-06T11:00:00Z' })], gifts)).toEqual({ left: 0, notes: ['Alt købt'], preview: [], more: 0, span: null })
    expect(listSummary([], gifts)).toEqual({ left: 0, notes: ['Ingen varer'], preview: [], more: 0, span: null })
    expect(listSummary([item({ pending: true, plan_id: 'P' }), item({ pending: true, plan_id: 'P', name: 'Løg', key: 'løg' })], shop).notes).toEqual(['2 nye fra madplanen'])
  })

  it('spans the plan dates its lines are for, bought ones included and cleared ones left out', () => {
    const items = [
      item({ plan_id: 'P', plan_date: '2026-12-09' }),
      item({ plan_id: 'P', plan_date: '2026-12-07', name: 'Løg', key: 'løg', checked_at: '2026-12-06T11:00:00Z' }),
      item({ plan_id: 'P', plan_date: '2026-12-13', name: 'Mel', key: 'mel', pending: true }),
      item({ plan_id: 'P', plan_date: '2026-12-01', name: 'Ris', key: 'ris', cleared_at: '2026-12-02T11:00:00Z' }),
      item({ name: 'Kaffe', key: 'kaffe' }),
    ]
    expect(listSummary(items, shop).span).toEqual(['2026-12-07', '2026-12-13'])
  })
})

describe('list kinds', () => {
  it('groups groceries by aisle and everything else not at all by default', () => {
    expect(defaultGroupBy('dagligvarer')).toBe('varegruppe')
    for (const k of ['gaver', 'apotek', 'byggemarked', 'toj', 'fest', 'rejse', 'husprojekter', 'haveprojekter', 'andet'] as const) expect(defaultGroupBy(k)).toBe('ingen')
  })

  it('suggests from the grocery catalogue only on grocery lists and drops amounts on projects', () => {
    expect(kindRules('dagligvarer')).toEqual({ grocery: true, amounts: true })
    expect(kindRules('apotek')).toEqual({ grocery: false, amounts: true })
    expect(kindRules('andet')).toEqual({ grocery: false, amounts: true })
    expect(kindRules('husprojekter')).toEqual({ grocery: false, amounts: false })
    expect(kindRules('haveprojekter')).toEqual({ grocery: false, amounts: false })
  })

  it('treats the meal-plan list as groceries and unknown kinds as Andet', () => {
    expect(listKind({ is_default: true, kind: 'andet' })).toBe('dagligvarer')
    expect(listKind({ is_default: false } as never)).toBe('andet')
  })

  it('offers grouping by dinner only on the meal-plan list and falls back to aisles elsewhere', () => {
    expect(groupOptions({ is_default: true })).toEqual(['varegruppe', 'opskrift', 'ingen'])
    expect(groupOptions({ is_default: false })).toEqual(['varegruppe', 'ingen'])
    expect(listGrouping({ is_default: false, group_by: 'opskrift' })).toBe('varegruppe')
    expect(listGrouping({ is_default: true, group_by: 'opskrift' })).toBe('opskrift')
  })

  it('finds every list of the same kind, counting the meal-plan list as groceries', () => {
    const l = (id: string, kind: ShoppingList['kind'], is_default = false) => ({ id, name: id, kind, group_by: 'ingen', position: 0, is_default, private: false, deleted_at: null }) as ShoppingList
    const lists = [l('home', 'andet', true), l('netto', 'dagligvarer'), l('xmas', 'gaver'), l('bday', 'gaver')]
    expect([...sameKindLists(lists, 'dagligvarer')]).toEqual(['home', 'netto'])
    expect([...sameKindLists(lists, 'gaver')]).toEqual(['xmas', 'bday'])
  })

})

describe('dinnerSections', () => {
  const planned = (over: Partial<ListItem>) => item({ plan_id: 'P', created_at: '2026-12-06T09:00:00Z', ...over })

  it('makes one card per dinner, titled with the day and dish, in day order', () => {
    const rows = buildRows([
      planned({ name: 'Svinekam', key: 'svinekam', category: 'meat', plan_date: '2026-12-08', note: 'tir 8.: Ribbensteg med rødkål' }),
      planned({ name: 'Rødkål', key: 'rødkål', category: 'vegetable', plan_date: '2026-12-08', note: 'tir 8.: Ribbensteg med rødkål' }),
      planned({ name: 'Pasta', key: 'pasta', category: 'grain', plan_date: '2026-12-07', note: 'man 7.: Carbonara · spaghetti' }),
    ], true)
    const s = dinnerSections(rows)
    expect(s.map((x) => x.label)).toEqual(['Man 7.: Carbonara', 'Tir 8.: Ribbensteg med rødkål'])
    expect(s[1].rows.map((r) => r.name)).toEqual(['Rødkål', 'Svinekam'])
  })

  it('puts an ingredient several dinners share under the first of them, once', () => {
    const rows = buildRows([
      planned({ name: 'Pasta', key: 'pasta', plan_date: '2026-12-07', note: 'man 7.: Carbonara' }),
      planned({ name: 'Løg', key: 'løg', plan_date: '2026-12-07', note: 'man 7. og tor 10.: Carbonara, Chili' }),
      planned({ name: 'Bønner', key: 'bønner', plan_date: '2026-12-10', note: 'tor 10.: Chili' }),
    ], true)
    const s = dinnerSections(rows)
    expect(s.map((x) => [x.label, x.rows.map((r) => r.name)])).toEqual([['Man 7.: Carbonara', ['Løg', 'Pasta']], ['Tor 10.: Chili', ['Bønner']]])
  })

  it('drops the sub-line for items of one dinner and names only the other dinners otherwise', () => {
    const rows = buildRows([
      planned({ name: 'Pasta', key: 'pasta', plan_date: '2026-12-07', note: 'man 7.: Carbonara' }),
      planned({ name: 'Løg', key: 'løg', plan_date: '2026-12-07', note: 'man 7. og tor 10.: Carbonara, Chili' }),
      planned({ name: 'Salt', key: 'salt', plan_date: '2026-12-07', note: 'man 7., tor 10. og lør 12.' }),
      planned({ name: 'Bønner', key: 'bønner', plan_date: '2026-12-10', note: 'tor 10.: Chili' }),
      planned({ name: 'Mælk', key: 'mælk', plan_date: '2026-12-07', note: 'man 7.: Carbonara' }),
      item({ name: 'Mælk', key: 'mælk' }),
    ], true)
    const subs = dinnerSections(rows)[0].subs!
    const byName = (n: string) => subs.get(rows.find((r) => r.name === n)!.key)
    expect(byName('Pasta')).toBe('')
    expect(byName('Løg')).toBe('også tor 10.: Chili')
    expect(byName('Salt')).toBe('også tor 10. og lør 12.: Chili')
    expect(byName('Mælk')).toBeUndefined()
  })

  it('collects items without a dinner in a last card, and leaves out bought items', () => {
    const rows = buildRows([
      planned({ name: 'Pasta', key: 'pasta', plan_date: '2026-12-07', note: 'man 7.' }),
      item({ name: 'Opvasketabs', key: 'opvasketabs', category: 'household' }),
      planned({ name: 'Æg', key: 'æg', plan_date: '2026-12-07', note: 'man 7.', checked_at: '2026-12-06T11:00:00Z' }),
    ], true)
    expect(dinnerSections(rows).map((x) => [x.label, x.rows.map((r) => r.name)])).toEqual([['Man 7.', ['Pasta']], ['Andet', ['Opvasketabs']]])
  })

  it('files an item someone also added by hand under its dinner', () => {
    const rows = buildRows([planned({ name: 'Mælk', plan_date: '2026-12-09', note: 'ons 9.: Grød' }), item({ name: 'Mælk' })], true)
    expect(dinnerSections(rows).map((x) => x.label)).toEqual(['Ons 9.: Grød'])
  })

  it('names a dinner from items shared with other days, or from items not on the list yet', () => {
    const rows = buildRows([planned({ name: 'Kartofler', key: 'kartofler', plan_date: '2026-12-10', note: 'tor 10. og fre 11.: Pestomørbrad, Grønne deller' })], true)
    expect(dinnerSections(rows).map((x) => x.label)).toEqual(['Tor 10.: Pestomørbrad'])
    const vague = buildRows([planned({ name: 'Salt', key: 'salt', plan_date: '2026-12-12', note: 'lør 12. og søn 13.: Gryde, med linser, Suppe' })], true)
    expect(dinnerSections(vague).map((x) => x.label)).toEqual(['Lør 12.'])
    expect(dinnerSections(vague, [planned({ plan_date: '2026-12-12', pending: true, note: 'lør 12.: Gryde, med linser' })]).map((x) => x.label)).toEqual(['Lør 12.: Gryde, med linser'])
  })

  it('orders dinners by date across plans', () => {
    const rows = buildRows([
      planned({ plan_id: 'NEW', name: 'Ris', key: 'ris', plan_date: '2026-12-07', note: 'man 7.: Curry', created_at: '2026-12-07T09:00:00Z' }),
      planned({ plan_id: 'OLD', name: 'Brød', key: 'brød', plan_date: '2026-12-05', note: 'lør 5.: Sandwich', created_at: '2026-12-01T09:00:00Z' }),
    ], true)
    expect(dinnerSections(rows).map((x) => x.label)).toEqual(['Lør 5.: Sandwich', 'Man 7.: Curry'])
  })

  it('files a row from before dates by its date, without a dish name', () => {
    const rows = buildRows([planned({ name: 'Ris', key: 'ris', plan_date: '2026-12-08', note: 'dag 2: Curry' })], true)
    expect(dinnerSections(rows).map((x) => x.label)).toEqual(['Tir 8.'])
  })
})

describe('openSections', () => {
  it('files unfiled items on non-grocery lists under Andet instead of Kolonial', () => {
    const rows = buildRows([item({ name: 'Maling', key: 'maling', category: 'other' }), item({ name: 'Skruer', key: 'skruer', category: 'tools' })], true)
    expect(openSections(rows, 'varegruppe', false).map((s) => s.label)).toEqual(['Byggemarked', 'Andet'])
    expect(openSections(rows, 'varegruppe', true).map((s) => s.label)).toEqual(['Kolonial', 'Husholdning og pleje'])
  })

  it('keeps items in their own order without grouping', () => {
    const rows = buildRows([item({ name: 'B', key: 'b', position: 2 }), item({ name: 'A', key: 'a', position: 1 })], false)
    expect(openSections(rows, 'ingen', true).map((s) => s.rows.map((r) => r.name))).toEqual([['A', 'B']])
  })
})

describe('avatars', () => {
  const shared = { private: false }
  const names = { me: 'Oskar', emma: 'emma' }
  const rowBy = (over: Partial<ListItem>) => buildRows([item({ plan_id: null, ...over })], false)[0]

  it('shows the initial of another member on a shared list', () => {
    expect(rowAvatar(rowBy({ added_by: 'emma' }), shared, 'me', names)).toEqual({ initial: 'E', name: 'emma' })
  })

  it('gives your own rows no avatar', () => {
    expect(rowAvatar(rowBy({ added_by: 'me' }), shared, 'me', names)).toBeNull()
  })

  it('gives no avatar on a private list, to plan lines or to merged lines', () => {
    expect(rowAvatar(rowBy({ added_by: 'emma' }), { private: true }, 'me', names)).toBeNull()
    expect(rowAvatar(rowBy({ added_by: 'emma', plan_id: 'P' }), shared, 'me', names)).toBeNull()
    const merged = buildRows([item({ plan_id: null, added_by: 'emma' }), item({ plan_id: null, added_by: 'me' })], true)[0]
    expect(merged.parts).toHaveLength(2)
    expect(rowAvatar(merged, shared, 'me', names)).toBeNull()
  })

  it('marks a member who has left with a question mark', () => {
    expect(rowAvatar(rowBy({ added_by: 'gone' }), shared, 'me', names)).toEqual({ initial: '?', name: 'en anden' })
  })

  it('keeps the slot only while a row shows an avatar', () => {
    const emma = rowBy({ added_by: 'emma' })
    const mine = rowBy({ added_by: 'me' })
    expect(hasAvatarSlot([mine, emma], shared, 'me', names)).toBe(true)
    expect(hasAvatarSlot([mine], shared, 'me', names)).toBe(false)
    expect(hasAvatarSlot([emma], { private: true }, 'me', names)).toBe(false)
    expect(hasAvatarSlot([], shared, 'me', names)).toBe(false)
  })
})

describe('zones', () => {
  const ids = (zones: { id: string }[]) => zones.map((g) => g.id)

  it('offers the zones in the household order, without Andet', () => {
    expect(ids(groupChoices())).toEqual(['produce', 'bread', 'pantry', 'meat', 'chilled', 'frozen', 'drinks', 'household'])
    expect(ids(groupChoices(true, { meat: 0, produce: 1 }))[0]).toBe('meat')
  })

  it('keeps a category already in the chosen zone and otherwise gives the zone its own', () => {
    const chilled = STORE_GROUPS.find((g) => g.id === 'chilled')!
    expect(movedCategory('cheese', chilled)).toBe('cheese')
    expect(movedCategory('grain', chilled)).toBe('dairy')
    expect(movedCategory('tools', STORE_GROUPS.find((g) => g.id === 'household')!)).toBe('tools')
    expect(movedCategory('kids', STORE_GROUPS.find((g) => g.id === 'pantry')!)).toBe('grain')
  })

  it('orders zones by the household ranks, falling back to the default for unknown or missing ids, Andet last', () => {
    expect(ids(zoneOrder())).toEqual(ids(STORE_GROUPS))
    const order = { household: 0, drinks: 1, produce: 2, gone: 3, unfiled: -5 }
    expect(ids(zoneOrder(order))).toEqual(['household', 'drinks', 'bread', 'produce', 'pantry', 'meat', 'chilled', 'frozen', 'unfiled'])
    expect(ids(zoneOrder(cleanOrder({ meat: 'x', frozen: 0 })))[0]).toBe('frozen')
    expect(cleanOrder(['meat'])).toEqual({})
    expect(cleanOrder(null)).toEqual({})
  })

  it('round-trips an arranged order and knows the default', () => {
    const arranged = [...movableZones()].reverse()
    expect(ids(movableZones(orderOf(arranged)))).toEqual(ids(arranged))
    expect(isDefaultOrder({})).toBe(true)
    expect(isDefaultOrder(orderOf(movableZones()))).toBe(true)
    expect(isDefaultOrder(orderOf(arranged))).toBe(false)
  })

  it('sorts Køl by shelf: dairy, eggs, cheese, then cold cuts, each by name', () => {
    const rows = buildRows([
      item({ id: '1', name: 'Rullepølse', key: 'rullepølse', category: 'chilled', plan_id: null }),
      item({ id: '2', name: 'Cheddar', key: 'cheddar', category: 'cheese', plan_id: null }),
      item({ id: '3', name: 'Æg', key: 'æg', category: 'egg', plan_id: null }),
      item({ id: '4', name: 'Smør', key: 'smør', category: 'dairy', plan_id: null }),
      item({ id: '5', name: 'Mælk', key: 'mælk', category: 'dairy', plan_id: null }),
    ], true)
    const [kol] = sections(rows)
    expect(kol.label).toBe('Køl')
    expect(kol.rows.map((r) => r.name)).toEqual(['Mælk', 'Smør', 'Æg', 'Cheddar', 'Rullepølse'])
    expect(blocks(kol.rows).map((b) => (b.kind === 'row' ? b.row.name : b.label))).toEqual(['Mælk', 'Smør', 'Æg', 'Cheddar', 'Rullepølse'])
  })

  it('lays sections out in the household order', () => {
    const rows = buildRows([
      item({ id: '1', name: 'Mælk', key: 'mælk', category: 'dairy', plan_id: null }),
      item({ id: '2', name: 'Løg', key: 'løg', category: 'vegetable', plan_id: null }),
      item({ id: '3', name: 'Lego', key: 'lego', category: 'unfiled', plan_id: null }),
    ], true)
    expect(openSections(rows, 'varegruppe', true, [], { chilled: 0 }).map((s) => s.label)).toEqual(['Køl', 'Frugt og grønt', 'Andet'])
  })
})

describe('planPendingCount', () => {
  it('counts the lines waiting for the review that would go on the list, one per row, leaving out pre-ticked staples', () => {
    const items = [
      item({ plan_id: 'P', pending: true, key: 'løg', name: 'Løg' }),
      item({ plan_id: 'P', pending: true, key: 'mælk', name: 'Mælk', plan_date: '2026-12-14' }),
      item({ plan_id: 'P', pending: true, key: 'mælk', name: 'Mælk', plan_date: '2026-12-15' }),
      item({ plan_id: 'P', pending: true, key: 'salt', name: 'Salt', have_at: '2026-12-10T10:00:00Z' }),
      item({ plan_id: 'P', pending: false, key: 'ris', name: 'Ris' }),
      item({ plan_id: 'P', pending: true, key: 'smør', name: 'Smør', cleared_at: '2026-12-10T10:00:00Z' }),
      item({ plan_id: 'Q', pending: true, key: 'æg', name: 'Æg' }),
    ]
    expect(planPendingCount(items, 'P')).toBe(2)
    expect(planPendingCount(items, 'R')).toBe(0)
  })
})

describe('keeping kinds of one item apart', () => {
  const kind = (key: string, over: Partial<ListItem> = {}) => listItem({ name: key, key, category: 'vegetable', family: 'tomat', ...over })

  it('rows the household kept apart stand alone in their category', () => {
    const rows = buildRows([kind('tomat', { kept_apart: true }), kind('cherrytomat', { kept_apart: true })], true)
    expect(blocks(rows).map((b) => b.kind)).toEqual(['row', 'row'])
  })

  it('two kinds added later are suggested again, one alone is not', () => {
    const kept = [kind('tomat', { kept_apart: true }), kind('cherrytomat', { kept_apart: true })]
    expect(blocks(buildRows([...kept, kind('bøftomat')], true)).every((b) => b.kind === 'row')).toBe(true)
    const again = blocks(buildRows([...kept, kind('bøftomat'), kind('blommetomat')], true))
    expect(again.filter((b) => b.kind === 'family').map((b) => b.kind === 'family' && b.rows.map((r) => r.name))).toEqual([['blommetomat', 'bøftomat']])
  })

  it('keepApartPatches marks the open lines of the group, and revertPatches undoes exactly that', () => {
    const lines = [kind('tomat'), kind('cherrytomat'), kind('bøftomat', { checked_at: '2026-12-06T11:00:00Z' })]
    const patches = keepApartPatches(buildRows(lines, true))
    expect(patches.map((p) => p.id).sort()).toEqual([lines[0].id, lines[1].id].sort())
    expect(revertPatches(lines, patches).map((p) => p.patch)).toEqual([{ kept_apart: false }, { kept_apart: false }])
  })

  it('revertPatches restores a line that was already bought as another kind', () => {
    const lines = [kind('tomat'), kind('cherrytomat', { merged_into_key: 'bøftomat', merged_into_name: 'bøftomater' })]
    const back = revertPatches(lines, [{ id: lines[1].id, patch: { merged_into_key: 'tomat', merged_into_name: 'tomater' } }])
    expect(back).toEqual([{ id: lines[1].id, patch: { merged_into_key: 'bøftomat', merged_into_name: 'bøftomater' } }])
  })
})
