import { describe, expect, it } from 'vitest'
import type { MenuGroceryLine } from './festApi'
import type { Candidate, PortionRule } from './festModel'
import type { Placed } from './festPicker'
import { CHEESE_BOARD_KEY, menuShopping } from './festShopping'
import { buildRows, BUY_ON_DAY, openSections, reconcileMenu } from './shoppingLists'
import { line, listItem } from './testFixtures'
import { NO_LEAD_WORDS } from '../supabase/functions/_shared/leadWords'

const RULES: PortionRule[] = [{ course: 'forret', kind: 'fish', factor: 0.5, per_guest: null }, { course: 'ost', kind: 'batch', factor: null, per_guest: null }]
const dish = (id: string, pairing: Partial<Candidate['pairing']> = {}) => ({ id, name: id === 'torsk' ? 'Torsk med dild' : 'Æblekage', pairing: { course_fit: 'classic', menu_match: true, ...pairing } }) as Candidate
const fresh = (l: ReturnType<typeof line>, f: boolean): MenuGroceryLine => ({ ...l, fresh: f })

const MENU = { id: 'M', date: '2026-12-31', people: 8 }
const PLACED: Placed[] = [
  { course: 'forret', slot: 1, recipe: dish('torsk', { portion_kind: 'fish' }) },
  { course: 'dessert', slot: 1, recipe: dish('kage') },
]
const LINES = [
  fresh(line('torsk', 0, '400 g torsk', { name: 'torsk', category: 'fish', parsed_item: 'torsk', parsed_quantity: 400, parsed_unit: 'g' }), true),
  fresh(line('torsk', 1, '1 bundt dild', { name: 'dild', category: 'vegetable', parsed_item: 'dild', parsed_quantity: 1, parsed_unit: 'bundt' }), true),
  fresh(line('kage', 0, '4 æbler', { name: 'æble', category: 'fruit', parsed_item: 'æble', parsed_quantity: 4, parsed_unit: null }), false),
]

describe('festmenu shopping list', () => {
  const lines = menuShopping(MENU, { forret: 1, dessert: 1, ost: 1 }, PLACED, LINES, RULES, NO_LEAD_WORDS)

  it('scales each course to its portion and marks what is bought on the day', () => {
    const torsk = lines.find((l) => l.key === 'torsk')!
    expect([torsk.qty, torsk.unit, torsk.buy_on, torsk.note, torsk.menu_id]).toEqual([400, 'g', '2026-12-31', 'Torsk med dild', 'M'])
    const aeble = lines.find((l) => l.key === 'æble')!
    expect([aeble.qty, aeble.buy_on]).toEqual([8, null])
  })

  it('puts the cheese board on the list as one line', () => {
    expect(lines.find((l) => l.key === CHEESE_BOARD_KEY)?.name).toBe('Oste til ostebordet')
  })

  it('lists what is bought on the day under its date: last until the day, first on the day, in every grouping', () => {
    const items = lines.map((l, i) => listItem({ ...l, id: `i${i}`, plan_id: null }))
    const rows = buildRows(items, true)
    const before = openSections(rows, 'varegruppe', true, items, {}, '2026-12-29')
    const onDay = before.at(-1)!
    expect([onDay.id, onDay.label, onDay.day]).toEqual([`${BUY_ON_DAY}-2026-12-31`, 'Køb tor 31. dec', '2026-12-31'])
    expect(onDay.rows.map((r) => r.parts[0].key).sort()).toEqual(['dild', 'torsk'])
    expect(before.slice(0, -1).flatMap((s) => s.rows).some((r) => r.parts[0].key === 'torsk')).toBe(false)
    expect(openSections(rows, 'varegruppe', true, items, {}, '2026-12-31')[0].day).toBe('2026-12-31')
    expect(openSections(rows, 'opskrift', true, items, {}, '2026-12-31')[0].day).toBe('2026-12-31')
    expect(openSections(rows, 'ingen', true, items, {}, '2026-12-29').at(-1)!.day).toBe('2026-12-31')
  })

  it('keeps what was bought when a dish is swapped, and takes back the rest', () => {
    const bought = listItem({ id: 'b', key: 'torsk', menu_id: 'M', checked_at: '2026-12-30T10:00:00Z', recipe_id: 'torsk', note: 'Torsk med dild' })
    const open = listItem({ id: 'o', key: 'dild', menu_id: 'M' })
    const other = listItem({ id: 'x', key: 'dild', menu_id: null })
    const r = reconcileMenu('M', lines.filter((l) => l.key === 'æble'), [bought, open, other])
    expect(r.remove).toEqual(['o'])
    expect(r.update).toEqual([{ id: 'b', patch: { plan_date: null, recipe_id: null, note: null } }])
    expect(r.insert.map((l) => l.key)).toEqual(['æble'])
  })

  it('buys an accompaniment once, as the recipe is written', () => {
    const chutney = fresh(line('chutney', 0, '1 kg rødløg', { name: 'rødløg', category: 'vegetable', parsed_item: 'rødløg', parsed_quantity: 1, parsed_unit: 'kg', recipe_servings: '0' }), false)
    const out = menuShopping(MENU, { ost: 1 }, [{ course: 'ost', slot: 1, recipe: dish('chutney') }], [chutney], RULES, NO_LEAD_WORDS)
    expect([out.find((l) => l.key === 'rødløg')?.qty, out.find((l) => l.key === 'rødløg')?.unit]).toEqual([1, 'kg'])
  })

  it('buys a cake once per batch the guests need', () => {
    const cake = fresh(line('kage', 0, '200 g smør', { name: 'smør', category: 'dairy', parsed_item: 'smør', parsed_quantity: 200, parsed_unit: 'g', recipe_servings: '8' }), false)
    const kage = { ...dish('kage'), pairing: { ...dish('kage').pairing, batch: true, batch_servings: 8 } }
    const out = menuShopping({ ...MENU, people: 20 }, { dessert: 1 }, [{ course: 'dessert', slot: 1, recipe: kage }], [cake], RULES, NO_LEAD_WORDS)
    expect([out.find((l) => l.key === 'smør')?.qty, out.find((l) => l.key === 'smør')?.unit]).toEqual([600, 'g'])
  })
})
