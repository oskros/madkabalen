import { describe, expect, it } from 'vitest'
import { buildList } from './grocery'
import { buildRows, dinnerSections, foodLists, fromRecipe, partLabel, planLines, reconcile, recipeLines, recipeOnList, recipeRows, type ListItem } from './shoppingLists'
import { line, listItem } from './testFixtures'

const AT = '2026-12-30T10:00:00.000Z'
let n = 0
const newId = () => `new-${++n}`

const lines = [
  line('lasagne', 0, '500 g hakket oksekød', { name: 'hakket oksekød', category: 'meat', parsed_quantity: 500, parsed_unit: 'g' }),
  line('lasagne', 1, '2 løg', { name: 'løg', category: 'vegetable', parsed_quantity: 2 }),
  line('lasagne', 2, '1 tsk salt', { name: 'salt', category: 'spice', parsed_quantity: 1, parsed_unit: 'tsk' }),
  line('lasagne', 3, 'ovnfast fad', { name: 'ovnfast fad', category: 'other', shop: { not_bought: 'equipment' } as never }),
  line('lasagne', 4, 'vand', { name: 'vand', category: 'other', shop: { not_bought: 'tap_water' } as never }),
]

function added(listId = 'L', servings = 4): ListItem[] {
  const items = buildList(lines, servings, new Map([['lasagne', 1]]))
  const staples = new Set(items.filter((i) => i.facts?.staple).map((i) => i.key))
  return recipeRows(recipeLines('lasagne', 'Lasagne', items), listId, 'me', staples, AT, newId)
}

describe('a recipe put on a list from its sheet', () => {
  it('goes through the plan pipeline: water is left out, staples and kitchen tools arrive as had', () => {
    const rows = added()
    expect(rows.map((r) => r.key).sort()).toEqual(['hakket oksekød', 'løg', 'ovnfast fad', 'salt'])
    const had = rows.filter((r) => r.have_at !== null).map((r) => r.key).sort()
    expect(had).toEqual(['ovnfast fad', 'salt'])
    expect(rows.every((r) => fromRecipe(r) && r.recipe_id === 'lasagne' && r.note === 'Lasagne' && !r.pending)).toBe(true)
  })

  it('scales to the servings shown on the sheet', () => {
    expect(added('L', 2).find((r) => r.key === 'hakket oksekød')!.qty).toBe(250)
  })

  it('names its dish where a plan line names its dinner', () => {
    const row = added()[0]
    expect(partLabel(row, () => 'dig')).toBe('Lasagne')
    expect(partLabel(listItem(), () => 'dig')).toBe('dig')
  })
})

describe('recipeOnList: the duplicate rule', () => {
  it('finds nothing on a list without the recipe, nor on another list', () => {
    expect(recipeOnList(added('Other'), 'L', 'lasagne')).toEqual({ from: null, added: [] })
  })

  it('finds an earlier add from the sheet, and offers its lines for removal, had staples included', () => {
    const rows = added()
    const on = recipeOnList(rows, 'L', 'lasagne')
    expect(on.from).toBe('recipe')
    expect(on.added.map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort())
  })

  it('finds the plan\'s lines for the dish, pending review or not, and offers nothing to remove', () => {
    const plan = [listItem({ key: 'løg', plan_id: 'P', recipe_id: 'lasagne', pending: true }), listItem({ key: 'salt', plan_id: 'P', recipe_id: 'lasagne', have_at: AT })]
    expect(recipeOnList(plan, 'L', 'lasagne')).toEqual({ from: 'plan', added: [] })
    expect(recipeOnList([plan[0], ...added()], 'L', 'lasagne').from).toBe('plan')
  })

  it('finds a festmenu\'s lines for the dish', () => {
    expect(recipeOnList([listItem({ menu_id: 'M', recipe_id: 'lasagne' })], 'L', 'lasagne').from).toBe('menu')
  })

  it('does not count what was bought, cleared or only marked had', () => {
    const rows = added().map((r) => ({ ...r, checked_at: AT }))
    expect(recipeOnList(rows, 'L', 'lasagne')).toEqual({ from: null, added: [] })
    expect(recipeOnList(added().map((r) => ({ ...r, cleared_at: AT })), 'L', 'lasagne').from).toBeNull()
    expect(recipeOnList(added().filter((r) => r.have_at !== null), 'L', 'lasagne').from).toBeNull()
  })
})

describe('a plan that gets a recipe already put on its list', () => {
  const items = buildList(lines, 4, new Map([['lasagne', 1]]))
  const wanted = planLines('P', items, new Map([[1, 'Lasagne']]), new Map([[1, '2027-01-04']]), '2026-12-30')

  it('takes the sheet\'s lines over instead of adding its own beside them', () => {
    const sheet = added()
    const r = reconcile('P', wanted, [], new Set(['salt']), sheet)
    expect(r.insert).toEqual([])
    expect(r.update.map((u) => u.id).sort()).toEqual(sheet.map((s) => s.id).sort())
    expect(r.update.every((u) => u.patch.plan_id === 'P' && u.patch.plan_date === '2027-01-04')).toBe(true)
  })

  it('keeps what was bought for the sheet as bought, with its amount', () => {
    const sheet = added().map((s) => (s.key === 'løg' ? { ...s, checked_at: AT, qty: 7 } : s))
    const patch = reconcile('P', wanted, [], new Set(), sheet).update.find((u) => u.id === sheet.find((s) => s.key === 'løg')!.id)!.patch
    expect(patch.plan_id).toBe('P')
    expect('qty' in patch).toBe(false)
  })

  it('takes one line per ingredient, so a recipe added twice keeps its second set', () => {
    const r = reconcile('P', wanted, [], new Set(), [...added(), ...added()])
    expect(r.update).toHaveLength(wanted.length)
    expect(r.insert).toEqual([])
  })

  it('adds as before with nothing to take over', () => {
    expect(reconcile('P', wanted, [], new Set()).insert).toHaveLength(wanted.length)
  })
})

describe('grouping by recipe', () => {
  it('gives the recipe its own card after the dinners, named after the dish', () => {
    const plan = listItem({ key: 'mælk', plan_id: 'P', plan_date: '2027-01-04', recipe_id: 'grød', note: 'man 4.: Grød' })
    const rows = buildRows([plan, ...added().filter((r) => r.have_at === null), listItem({ key: 'kaffe', name: 'Kaffe', category: 'drinks' })], true)
    const s = dinnerSections(rows)
    expect(s.map((x) => [x.label, x.recipe ?? null])).toEqual([['Man 4.: Grød', null], ['Lasagne', 'lasagne'], ['Andet', null]])
    const card = s[1]
    expect(card.rows.map((r) => r.name).sort()).toEqual(['hakket oksekød', 'løg'])
    expect([...card.subs!.values()]).toEqual(['', ''])
  })
})

describe('foodLists', () => {
  it('offers the lists food is bought for', () => {
    const list = (id: string, kind: string, is_default = false) => ({ id, name: id, kind, group_by: 'ingen', position: 0, is_default, private: false, deleted_at: null }) as never
    expect(foodLists([list('main', 'andet', true), list('byg', 'byggemarked'), list('jul', 'fest')]).map((l: { id: string }) => l.id)).toEqual(['main', 'jul'])
  })
})
