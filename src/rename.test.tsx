import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Learned, ShopItem } from './addSearch'
import { RowSheet } from './ListSheets'
import { canRename, handPlaced, renamePatch, unrenamePatch } from './rename'
import { buildRows, type ListItem } from './shoppingLists'
import { listItem } from './testFixtures'

const SHOP: ShopItem[] = [{ name: 'skinke', category: 'meat', uses: 3, aliases: ['røget skinke'] }]
const NONE: Learned = { household: {}, mine: {} }
const rowOf = (...items: ListItem[]) => buildRows(items, true)[0]
const typed = (over: Partial<ListItem> = {}) => listItem({ name: 'pålæg', key: 'pålæg', category: 'unfiled', ...over })

describe('canRename', () => {
  it('allows lines the family typed', () => {
    expect(canRename(rowOf(typed(), typed()))).toBe(true)
  })
  it('refuses lines from the madplan', () => {
    expect(canRename(rowOf(typed({ plan_id: 'P' })))).toBe(false)
    expect(canRename(rowOf(typed({ recipe_id: 'R' })))).toBe(false)
    expect(canRename(rowOf(typed(), typed({ plan_id: 'P' })))).toBe(false)
  })
  it('refuses a merged line until it is split', () => {
    expect(canRename(rowOf(typed({ merged_into_key: 'ost', merged_into_name: 'ost' })))).toBe(false)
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
    const p = typed({ family: 'pålæg' })
    expect(unrenamePatch(p)).toEqual({ name: 'pålæg', key: 'pålæg', category: 'unfiled', family: 'pålæg' })
  })
})

describe('RowSheet name', () => {
  const render = (row: ReturnType<typeof rowOf>, onRename?: (n: string) => void) => renderToStaticMarkup(
    <RowSheet row={row} aisles={false} grocery order={{}} amounts label={() => ''} onClose={() => {}} onCategory={() => {}} onRemove={() => {}} onRename={onRename} />,
  )
  it('is an editable field for a typed line, without focus on open', () => {
    const html = render(rowOf(typed()), () => {})
    expect(html).toMatch(/<h2[^>]*><input class="row-name-input" aria-label="Navn"[^>]*autoCapitalize="none"[^>]*value="pålæg"\/><\/h2>/)
    expect(html).not.toContain('autofocus')
    expect(html).not.toContain('Omdøb')
  })
  it('is plain text for a madplan line', () => {
    const html = render(rowOf(typed({ plan_id: 'P' })))
    expect(html).not.toContain('<input')
    expect(html).toContain('>pålæg</h2>')
  })
})
