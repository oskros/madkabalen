import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Learned, ShopItem } from './addSearch'
import { RowSheet } from './ListSheets'
import { canEdit, draftOf, editPatches, handPlaced, readQty, renamePatch, restorePatch, stepQty, unitChoices } from './rename'
import { buildRows, type ListItem } from './shoppingLists'
import { listItem } from './testFixtures'

const SHOP: ShopItem[] = [{ name: 'skinke', category: 'meat', uses: 3, aliases: ['røget skinke'] }]
const NONE: Learned = { household: {}, mine: {} }
const rowOf = (...items: ListItem[]) => buildRows(items, true)[0]
const typed = (over: Partial<ListItem> = {}) => listItem({ name: 'pålæg', key: 'pålæg', category: 'unfiled', ...over })

describe('canEdit', () => {
  it('allows lines the family typed', () => {
    expect(canEdit(rowOf(typed(), typed()))).toBe(true)
  })
  it('refuses lines from the madplan', () => {
    expect(canEdit(rowOf(typed({ plan_id: 'P' })))).toBe(false)
    expect(canEdit(rowOf(typed({ recipe_id: 'R' })))).toBe(false)
    expect(canEdit(rowOf(typed(), typed({ plan_id: 'P' })))).toBe(false)
  })
  it('refuses a merged line until it is split', () => {
    expect(canEdit(rowOf(typed({ merged_into_key: 'ost', merged_into_name: 'ost' })))).toBe(false)
  })
})

describe('renamePatch', () => {
  it('renames through itemName and re-sorts by the new name', () => {
    expect(renamePatch(rowOf(typed()), '  Røget   skinke ', SHOP, NONE, false, [])).toEqual({ name: 'røget skinke', key: 'skinke', category: 'meat', family: null })
  })
  it('keeps a proper name capitalised', () => {
    expect(renamePatch(rowOf(typed()), 'Earl Grey', [], NONE, false, [])?.name).toBe('Earl Grey')
  })
  it('does nothing for an empty or unchanged name', () => {
    expect(renamePatch(rowOf(typed()), '   ', SHOP, NONE, false, [])).toBeNull()
    expect(renamePatch(rowOf(typed()), 'Pålæg', SHOP, NONE, false, [])).toBeNull()
  })
  it('does nothing for a madplan line', () => {
    expect(renamePatch(rowOf(typed({ plan_id: 'P' })), 'skinke', SHOP, NONE, false, [])).toBeNull()
  })
  it('keeps a category the family chose by hand', () => {
    const learned: Learned = { household: { pålæg: 'frozen' }, mine: {} }
    const row = rowOf(typed({ category: 'frozen' }))
    expect(handPlaced(row, learned, false)).toBe(true)
    expect(renamePatch(row, 'skinke', SHOP, learned, false, [])?.category).toBe('frozen')
  })
  it('on a private list reads the person’s own choice first', () => {
    const learned: Learned = { household: { pålæg: 'frozen' }, mine: { pålæg: 'dairy' } }
    expect(handPlaced(rowOf(typed({ category: 'dairy' })), learned, true)).toBe(true)
    expect(handPlaced(rowOf(typed({ category: 'dairy' })), learned, false)).toBe(false)
  })
  it('leaves the category for the database to place when the new name is unknown', () => {
    expect(renamePatch(rowOf(typed({ category: 'vegetable' })), 'noget nyt', [], NONE, false, [])).toEqual({ name: 'noget nyt', key: '', category: 'vegetable', family: null })
  })
  it('undo puts back each line as it was', () => {
    const p = typed({ family: 'pålæg', qty: 2, unit: 'pakke', note: 'den røde' })
    expect(restorePatch(p)).toEqual({ name: 'pålæg', key: 'pålæg', category: 'unfiled', family: 'pålæg', qty: 2, unit: 'pakke', amount_text: null, note: 'den røde' })
  })
})

describe('draftOf', () => {
  it('opens with the name, one amount and unit, and the note', () => {
    expect(draftOf(rowOf(typed({ qty: 2, unit: 'dåse', note: 'hakkede' })))).toEqual({ name: 'pålæg', qty: '2', unit: 'dåse', note: 'hakkede', fixedAmount: null })
  })
  it('adds up parts in the same unit', () => {
    expect(draftOf(rowOf(typed({ qty: 1 }), typed({ qty: 1.5 })))).toMatchObject({ qty: '2½', unit: '' })
  })
  it('keeps an amount it cannot show as one number apart', () => {
    expect(draftOf(rowOf(typed({ amount_text: '1 pose + 200 g' })))).toMatchObject({ qty: '', unit: '', fixedAmount: '1 pose + 200 g' })
    expect(draftOf(rowOf(typed({ qty: 1, unit: 'kg' }), typed({ qty: 2 })))).toMatchObject({ qty: '', fixedAmount: expect.any(String) })
  })
  it('opens empty for a line without amount or note', () => {
    expect(draftOf(rowOf(typed()))).toEqual({ name: 'pålæg', qty: '', unit: '', note: '', fixedAmount: null })
  })
})

describe('amount field', () => {
  it('reads numbers as typed, empty as none, and refuses the rest', () => {
    expect(readQty('2')).toBe(2)
    expect(readQty('1,5')).toBe(1.5)
    expect(readQty('½')).toBe(0.5)
    expect(readQty('  ')).toBeNull()
    expect(readQty('abc')).toBeUndefined()
    expect(readQty('0')).toBeUndefined()
    expect(readQty('100000')).toBeUndefined()
  })
  it('steps by one, from none to 1 and from 1 to none', () => {
    expect(stepQty('', 1)).toBe('1')
    expect(stepQty('1', -1)).toBe('')
    expect(stepQty('2', 1)).toBe('3')
    expect(stepQty('1,5', 1)).toBe('2½')
    expect(stepQty('', -1)).toBe('')
    expect(stepQty('abc', 1)).toBe('abc')
  })
  it('keeps a stored unit that is not one of the usual ones', () => {
    expect(unitChoices('spsk')).toContain('spsk')
    expect(unitChoices('dåse').filter((u) => u === 'dåse')).toHaveLength(1)
  })
})

describe('editPatches', () => {
  const edit = (row: ReturnType<typeof rowOf>, over: Partial<ReturnType<typeof draftOf>>, renamed: Partial<ListItem> | null = null) => {
    const before = draftOf(row)
    return editPatches(row, { ...before, ...over }, before, renamed)
  }
  it('writes nothing when nothing changed', () => {
    expect(edit(rowOf(typed({ qty: 2, note: 'x' })), {})).toEqual([])
  })
  it('sets amount and unit, clearing a free-text amount', () => {
    const p = typed({ amount_text: 'lidt' })
    expect(edit(rowOf(p), { qty: '500', unit: 'g' })).toEqual([{ id: p.id, patch: { qty: 500, unit: 'g', amount_text: null } }])
  })
  it('clears the amount when Mængde is emptied, unit and all', () => {
    const p = typed({ qty: 2, unit: 'pakke' })
    expect(edit(rowOf(p), { qty: '' })).toEqual([{ id: p.id, patch: { qty: null, unit: null, amount_text: null } }])
  })
  it('does not write an amount it cannot read', () => {
    expect(edit(rowOf(typed({ qty: 2 })), { qty: 'abc' })).toEqual([])
  })
  it('sets a trimmed note and clears an empty one', () => {
    const p = typed({ note: 'gammel' })
    expect(edit(rowOf(p), { note: '  den   røde ' })).toEqual([{ id: p.id, patch: { note: 'den røde' } }])
    expect(edit(rowOf(p), { note: '   ' })).toEqual([{ id: p.id, patch: { note: null } }])
  })
  it('puts amount and note on the first part and clears the others', () => {
    const a = typed({ qty: 1 })
    const b = typed({ qty: 1, note: 'fra Mette' })
    const row = rowOf(a, b)
    expect(edit(row, { qty: '3', note: 'økologisk' }).map((x) => x.patch)).toEqual([
      { qty: 3, unit: null, amount_text: null, note: 'økologisk' },
      { qty: null, unit: null, amount_text: null, note: null },
    ])
  })
  it('renames every part', () => {
    const a = typed()
    const b = typed()
    const renamed = { name: 'skinke', key: 'skinke', category: 'meat', family: null }
    expect(edit(rowOf(a, b), { name: 'skinke' }, renamed).map((x) => x.patch)).toEqual([renamed, renamed])
  })
  it('never touches a madplan line', () => {
    expect(edit(rowOf(typed({ plan_id: 'P', note: 'fre 11.: Torsk med sennepssauce' })), { note: 'min note' })).toEqual([])
  })
})

describe('RowSheet editor', () => {
  const render = (row: ReturnType<typeof rowOf>, onEdit?: () => void, amounts = true) => renderToStaticMarkup(
    <RowSheet row={row} aisles={false} grocery order={{}} amounts={amounts} label={() => ''} onClose={() => {}} onCategory={() => {}} onRemove={() => {}} onEdit={onEdit} />,
  )
  it('shows name, Mængde, Enhed and note for a typed line, with one Gem in the top bar, without focus on open', () => {
    const html = render(rowOf(typed({ qty: 2, unit: 'pose', note: 'store' })), () => {})
    expect(html).toMatch(/<input class="text-input row-name-input" aria-label="Navn"[^>]*value="pålæg"/)
    expect(html).toMatch(/aria-label="Mængde"[^>]*value="2"/)
    expect(html).toMatch(/<select class="text-input" aria-label="Enhed"/)
    expect(render(rowOf(typed()), () => {})).toMatch(/<select class="text-input unset" aria-label="Enhed"/)
    expect(html).toMatch(/<option value="pose" selected="">pose<\/option>/)
    expect(html).toMatch(/aria-label="Note" placeholder="Note"[^>]*value="store"/)
    expect(html).toMatch(/class="sheet-action"><button class="btn primary small"[^>]*>Gem<\/button>/)
    expect(html).not.toContain('Annuller')
    expect(html).not.toContain('autofocus')
  })
  it('leaves out the amount when the list hides amounts', () => {
    expect(render(rowOf(typed()), () => {}, false)).not.toContain('Mængde')
  })
  it('is plain text for a madplan line, keeping its source line', () => {
    const html = render(rowOf(typed({ plan_id: 'P', note: 'fre 11.: Torsk med sennepssauce' })))
    expect(html).not.toContain('<input')
    expect(html).toContain('>pålæg</h2>')
  })
})
