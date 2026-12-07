import { describe, expect, it } from 'vitest'
import type { ListItem, ShoppingList } from './lists'
import { applyChange, cacheable, isNetworkError, readJson, readQueue, withQueue, type Data, type Op } from './listSync'

const list: ShoppingList = { id: 'L', name: 'Indkøb', kind: 'dagligvarer', group_by: 'varegruppe', position: 1, is_default: true, private: false, deleted_at: null }
const milk = { id: 'a', list_id: 'L', name: 'Mælk', checked_at: null, cleared_at: null } as ListItem
const base: Data = { lists: [list], items: [milk] }

describe('offline queue', () => {
  it('shows queued changes on top of the last known data', () => {
    const queue: Op[] = [
      { type: 'insert', table: 'list_items', id: 'b', row: { list_id: 'L', name: 'Brød' } },
      { type: 'update', table: 'list_items', id: 'a', patch: { checked_at: 'now' } },
      { type: 'rpc', table: 'list_items', id: 'b', fn: 'set_item_category', args: {}, patch: { category: 'bread' } },
    ]
    const out = withQueue(base, queue)
    expect(out.items.map((i) => [i.id, i.name, i.checked_at, i.category])).toEqual([['a', 'Mælk', 'now', undefined], ['b', 'Brød', undefined, 'bread']])
  })

  it('replays an insert only once', () => {
    const op: Op = { type: 'insert', table: 'list_items', id: 'a', row: { name: 'Mælk igen' } }
    expect(withQueue(base, [op]).items).toEqual([milk])
  })

  it('removes deleted items and lists', () => {
    expect(withQueue(base, [{ type: 'delete', table: 'list_items', id: 'a' }]).items).toEqual([])
  })

  it('takes changes from others as they come', () => {
    const next = applyChange(base, 'list_items', 'UPDATE', { ...milk, checked_at: 'x' }, null)
    expect(next.items[0].checked_at).toBe('x')
    expect(applyChange(base, 'list_items', 'DELETE', null, { id: 'a' }).items).toEqual([])
    expect(applyChange(base, 'shopping_lists', 'UPDATE', { ...list, deleted_at: 'x' }, null).lists).toEqual([])
  })

  it('tells a lost connection from a refused change', () => {
    expect(isNetworkError('TypeError: Failed to fetch', true)).toBe(true)
    expect(isNetworkError('Load failed', true)).toBe(true)
    expect(isNetworkError('new row violates row-level security policy', true)).toBe(false)
    expect(isNetworkError('anything', false)).toBe(true)
  })

  it('caches open items only and survives a broken cache', () => {
    const cleared = { ...milk, id: 'c', cleared_at: 'x' }
    expect(cacheable({ lists: [list], items: [milk, cleared] }).items).toEqual([milk])
    expect(readJson({ getItem: () => '{oops' }, 'k', 7)).toBe(7)
  })

  it('drops columns the database no longer has from changes queued by an older version', () => {
    const old: Op[] = [
      { type: 'insert', table: 'list_items', id: 'b', row: { list_id: 'L', name: 'Brød', plan_id: null, plan_day: null } },
      { type: 'update', table: 'list_items', id: 'a', patch: { note: 'x', plan_day: 2 } },
      { type: 'delete', table: 'list_items', id: 'c' },
    ]
    expect(readQueue({ getItem: () => JSON.stringify(old) }, 'k')).toEqual([
      { type: 'insert', table: 'list_items', id: 'b', row: { list_id: 'L', name: 'Brød', plan_id: null } },
      { type: 'update', table: 'list_items', id: 'a', patch: { note: 'x' } },
      { type: 'delete', table: 'list_items', id: 'c' },
    ])
    expect(readQueue({ getItem: () => '{"not":"a list"}' }, 'k')).toEqual([])
  })
})
