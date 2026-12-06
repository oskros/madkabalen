import shelfCsv from './fixtures/shelf_life.csv?raw'
import categoryCsv from './fixtures/category_defaults.csv?raw'
import { describe, expect, it } from 'vitest'
import { buildList, type Line } from './grocery'
import { addDays, shelfNotes, shopDay, type ShelfRow } from './shelf'
import { parseCsv, shelfTable } from './shelfData'

const lookup = shelfTable(shelfCsv, categoryCsv)
const shop = '2026-12-15'
const out = (k: number) => addDays(shop, k)

function row(key: string, ks: number[], extra: Partial<ShelfRow> = {}, category = 'vegetable'): ShelfRow {
  return { key, dates: ks.map(out), lines: [key], shelf: lookup(key, category), ...extra }
}
const note = (r: ShelfRow, today = shop) => shelfNotes([r], shop, today).get(r.key)

describe('shopDay', () => {
  it('is the day before the first dinner', () => {
    expect(shopDay('2026-12-16', '2026-12-14')).toBe('2026-12-15')
    expect(shopDay('2027-01-01', null)).toBe('2026-12-31')
  })
  it('is the ready day for a plan made for tonight', () => {
    expect(shopDay('2026-12-16', '2026-12-16')).toBe('2026-12-16')
  })
})

describe('shelfNotes', () => {
  it('says koriander for a dinner 5 days out will not keep', () => {
    expect(note(row('koriander', [1, 5]))).toEqual({ kind: 'late', date: '2026-12-20', text: 'Til søn 20., holder ikke så længe' })
  })
  it('leaves koriander alone within its 3 days', () => {
    expect(note(row('koriander', [1, 3]))).toBeUndefined()
  })
  it('says buy avocado hard for a dinner 5 days out', () => {
    expect(note(row('avocado', [5]))).toEqual({ kind: 'hard', date: null, text: 'Køb den hård' })
    expect(note(row('avocado', [1, 5]))).toEqual({ kind: 'hard', date: '2026-12-20', text: 'Til søn 20.: køb den hård' })
  })
  it('says buy tomatoes firm', () => {
    expect(note(row('tomat', [6], { family: 'tomat' }))?.text).toBe('Køb dem faste')
    expect(note(row('tomat', [2, 7], { family: 'tomat' }))?.text).toBe('Til tir 22.: køb dem faste')
  })
  it('says ripening fruit past its unripe days will not keep, even when another dinner only needs it hard', () => {
    expect(note(row('avocado', [7]))?.kind).toBe('late')
    expect(note(row('avocado', [5, 7]))).toEqual({ kind: 'late', date: '2026-12-22', text: 'Til tir 22., holder ikke så længe' })
  })
  it('treats fruit the recipe wants green or hard as not ripening', () => {
    expect(note(row('mango', [5], { lines: ['1 grøn mango'] }))?.kind).toBe('late')
    expect(note(row('mango', [3], { lines: ['1 grøn mango'] }))).toBeUndefined()
    expect(note(row('avocado', [5], { lines: ['2 faste avocadoer'] }))?.kind).toBe('late')
    expect(note(row('mango', [5], { lines: ['1 mango, i tern'] }))?.kind).toBe('hard')
  })
  it('gives frozen fish no note', () => {
    expect(note(row('laks', [5], { frozen: true }, 'fish'))).toBeUndefined()
    expect(note(row('laks', [5], {}, 'fish'))?.kind).toBe('late')
  })
  it('never notes long-life items', () => {
    expect(note(row('pasta', [6], {}, 'grain'))).toBeUndefined()
    expect(note(row('noget', [6], {}, 'ukendt'))).toBeUndefined()
  })
  it('ignores dinners already past', () => {
    expect(note(row('koriander', [5]), out(6))).toBeUndefined()
  })
})

describe('shelfTable', () => {
  it('reads the research CSV with quoted fields', () => {
    const tomat = parseCsv(shelfCsv).find((r) => r.name === 'tomat')!
    expect(tomat.list_hint).toBe('Opbevares ikke i køleskab; køb dem faste, hvis de skal bruges om nogle dage')
    expect(tomat.confidence).toBe('high')
  })
  it('uses the ingredient row, then the category, then long-life', () => {
    expect(lookup('avocado', 'fruit')).toEqual({ keeps_days: 3, ripens: true, ripe_keeps_days: 3, unripe_keeps_days: 6, confidence: 'high' })
    expect(lookup('pastinak', 'vegetable')?.keeps_days).toBe(4)
    expect(lookup('torsk', 'fish')?.keeps_days).toBe(3)
    expect(lookup('noget', 'ukendt')).toBeNull()
  })
})

describe('shelfNotes on a built list', () => {
  const line = (recipe_id: string, raw: string, name: string, category: string): Line => ({
    recipe_id, ingredient_index: 0, raw, name, category, parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4',
  })
  it('notes only the rows a late dinner needs', () => {
    const monday = '2026-12-14'
    const lines = [
      line('a', '1 bundt koriander', 'koriander', 'vegetable'), line('a', '4 gulerødder', 'gulerod', 'vegetable'),
      line('b', '1 bundt koriander', 'koriander', 'vegetable'), line('b', '2 avocadoer', 'avocado', 'fruit'),
    ]
    const items = buildList(lines, 4, new Map([['a', 3], ['b', 7]]))
    const rows = items.map((i): ShelfRow => ({ key: i.key, dates: i.days.map((d) => addDays(monday, d - 1)), lines: i.lines, shelf: lookup(i.key, i.category) }))
    const notes = shelfNotes(rows, shopDay(addDays(monday, 2), monday), monday)
    expect(Object.fromEntries([...notes].map(([k, n]) => [k, n.text]))).toEqual({ koriander: 'Til søn 20., holder ikke så længe', avocado: 'Køb den hård' })
  })
})
