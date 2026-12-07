import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ItemRow } from './ListRows'
import { buildRows, type ListItem } from './lists'

function item(over: Partial<ListItem>): ListItem {
  return {
    id: crypto.randomUUID(), list_id: 'L', name: 'Persille', qty: null, unit: null, amount_text: null, note: 'dag 2', key: 'persille',
    category: 'vegetable', position: 0, checked_at: null, checked_by: null, added_by: null, created_at: '2026-12-06T10:00:00Z',
    plan_id: 'P', plan_day: 2, plan_date: '2026-12-08', recipe_id: null, cleared_at: null, pending: false, have_at: null, family: null,
    merged_into_key: null, merged_into_name: null, ...over,
  }
}

const render = (items: ListItem[]) =>
  renderToStaticMarkup(<ItemRow row={buildRows(items, true)[0]} label={(p) => p.note ?? ''} who={() => 'dig'} onSettle={() => {}} onUncheck={() => {}} onMenu={() => {}} />)

describe('ItemRow', () => {
  it('shows evt. after the name of an item every recipe can do without', () => {
    const html = render([item({ amount_text: 'evt.' })])
    expect(html).toContain('<span class="strike">Persille</span><span class="row-evt">evt.</span>')
    expect(html).toContain('<span class="row-qty"></span>')
  })
  it('shows no evt. when another part needs it', () => {
    const html = render([item({ amount_text: 'evt.' }), item({ plan_id: null, qty: 1, unit: 'bundt' })])
    expect(html).not.toContain('row-evt')
    expect(html).toContain('<span class="row-qty">1 bundt</span>')
  })
})
