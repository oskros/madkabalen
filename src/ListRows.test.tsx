import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ItemRow } from './ListRows'
import { buildRows, type ListItem } from './shoppingLists'
import { listItem } from './testFixtures'

const item = (over: Partial<ListItem>) =>
  listItem({ name: 'Persille', note: 'dag 2', key: 'persille', category: 'vegetable', added_by: null, plan_id: 'P', plan_date: '2026-12-08', ...over })

const render = (items: ListItem[]) =>
  renderToStaticMarkup(<ItemRow row={buildRows(items, true)[0]} label={(p) => p.note ?? ''} onSettle={() => {}} onUncheck={() => {}} onMenu={() => {}} />)

describe('ItemRow', () => {
  it('shows evt. after the name of an item every recipe can do without', () => {
    const html = render([item({ amount_text: 'evt.' })])
    expect(html).toContain('<span class="strike">Persille</span><span class="row-optional">evt.</span>')
    expect(html).not.toContain('row-qty')
  })
  it('shows no evt. when another part needs it', () => {
    const html = render([item({ amount_text: 'evt.' }), item({ plan_id: null, qty: 1, unit: 'bundt' })])
    expect(html).not.toContain('row-optional')
    expect(html).toContain('<button type="button" class="row-qty" aria-label="Mængde af Persille">1 bundt</button>')
  })
  it('ticks only from the checkmark, named by the item; the rest of the row opens the editor', () => {
    const html = render([item({})])
    expect(html).toMatch(/<button type="button" role="checkbox" aria-checked="false" aria-label="Persille" class="tick-btn">/)
    expect(html).toContain('<button type="button" class="item-text" aria-haspopup="dialog">')
    expect(html).not.toMatch(/role="checkbox"[^>]*class="item-tap/)
  })
  it('shows the note under a typed item', () => {
    expect(render([item({ plan_id: null, plan_date: null, note: 'den røde' })])).toContain('<small class="row-hint">den røde</small>')
    expect(render([item({ plan_id: null, plan_date: null, note: null })])).not.toContain('row-hint')
  })
})
