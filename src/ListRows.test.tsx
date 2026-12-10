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
    expect(html).toContain('<span class="row-qty"></span>')
  })
  it('shows no evt. when another part needs it', () => {
    const html = render([item({ amount_text: 'evt.' }), item({ plan_id: null, qty: 1, unit: 'bundt' })])
    expect(html).not.toContain('row-optional')
    expect(html).toContain('<span class="row-qty">1 bundt</span>')
  })
  it('names who added an item, for the phone layout that has no avatar column', () => {
    const row = buildRows([item({ plan_id: null, added_by: 'u2' })], true)[0]
    const html = renderToStaticMarkup(<ItemRow row={row} label={() => ''} slot avatar={{ initial: 'E', name: 'Emma' }} onSettle={() => {}} onUncheck={() => {}} onMenu={() => {}} />)
    expect(html).toContain('<small class="row-hint row-by">Tilføjet af Emma</small>')
    expect(html).toContain('aria-label="Tilføjet af Emma">E</span>')
  })
})
