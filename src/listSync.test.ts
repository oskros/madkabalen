import { describe, expect, it } from 'vitest'
import type { ListItem, ShoppingList } from './shoppingLists'
import { applyBroadcast, applyChange, arrivalOf, asksReload, boughtOpenKey, cacheable, forgetLists, isBoughtOpen, setBoughtOpen, hasUnsent, isNetworkError, readJson, readQueue, withQueue, type Data, type Op } from './listSync'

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

  it('reads only a list as the queue', () => {
    expect(readQueue({ getItem: () => '{"not":"a list"}' }, 'k')).toEqual([])
  })
})

const memory = (entries: [string, string][]) => {
  const data = new Map(entries)
  return {
    data,
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => { data.delete(k) },
  }
}

describe('forgetLists', () => {
  it('removes cached household, plans, lists, member names, open Købt groups, unsent changes, review drafts and the last page per tab, keeps everything else', () => {
    const storage = memory([['madplan-lists:h1', '{}'], ['madplan-people:h1', '{}'], ['madplan-list-queue:h1', '[]'], ['madplan-review-draft:h1:u1:r1', '{}'], ['madplan-recipe-form:h1', '{}'], ['madplan-household:u1', '{}'], ['madplan-plans:u1', '[]'], ['madplan-bought-open:h1', '["l1"]'], ['madplan-last-page:lister', '#lister/l1'], ['madplan-last-page:madplan', '#madplan/p1'], ['madplan-theme', 'dark']])
    forgetLists(storage)
    expect([...storage.data.keys()]).toEqual(['madplan-theme'])
  })
})

describe('hasUnsent', () => {
  it('is true for a queued list change or a review draft only', () => {
    expect(hasUnsent(memory([['madplan-list-queue:h1', '[]'], ['madplan-lists:h1', '{}']]))).toBe(false)
    expect(hasUnsent(memory([['madplan-list-queue:h1', '[{"type":"delete","table":"list_items","id":"a"}]']]))).toBe(true)
    expect(hasUnsent(memory([['madplan-review-draft:h1:u1:r1', '{"rating":4,"comment":""}']]))).toBe(true)
    expect(hasUnsent(memory([['madplan-recipe-form:h1', '{"name":"Dal"}']]))).toBe(true)
  })
})

describe('applyBroadcast', () => {
  it('maps a row change from the database onto the lists', () => {
    const inserted = applyBroadcast(base, { table: 'list_items', type: 'INSERT', row_id: 'b', record: { id: 'b', list_id: 'L', name: 'Brød' } })
    expect(inserted.items.map((i) => i.name)).toEqual(['Mælk', 'Brød'])
    const updated = applyBroadcast(base, { table: 'list_items', type: 'UPDATE', row_id: 'a', record: { ...milk, checked_at: 'x' } })
    expect(updated.items[0].checked_at).toBe('x')
  })

  it('deletes by row id alone', () => {
    const out = applyBroadcast(base, { table: 'list_items', type: 'DELETE', row_id: 'a', record: null })
    expect(out.items).toEqual([])
    const gone = applyBroadcast(base, { table: 'shopping_lists', type: 'DELETE', row_id: 'L', record: null })
    expect(gone.lists).toEqual([])
  })

  it('drops a list deleted by an update', () => {
    const out = applyBroadcast(base, { table: 'shopping_lists', type: 'UPDATE', row_id: 'L', record: { ...list, deleted_at: 'x' } })
    expect(out.lists).toEqual([])
  })

  it('asks for a reload when a list is shared or made private', () => {
    const msg = { table: 'shopping_lists', type: 'RELOAD', row_id: 'L', record: null }
    expect(asksReload(msg)).toBe(true)
    expect(applyBroadcast(base, msg)).toBe(base)
    expect(asksReload({ table: 'list_items', type: 'UPDATE', row_id: 'a', record: milk })).toBe(false)
  })

  it('ignores anything else', () => {
    expect(applyBroadcast(base, null)).toBe(base)
    expect(applyBroadcast(base, { table: 'plans', type: 'INSERT', row_id: 'p', record: { id: 'p' } })).toBe(base)
    expect(applyBroadcast(base, { table: 'list_items', type: 'TRUNCATE', row_id: 'a', record: null })).toBe(base)
  })
})

describe('Købt open state', () => {
  const store = () => {
    const data = new Map<string, string>()
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  }
  const key = boughtOpenKey('h1')

  it('is closed until opened, and remembered per list', () => {
    const s = store()
    expect(isBoughtOpen(s, key, 'l1')).toBe(false)
    setBoughtOpen(s, key, 'l1', true)
    expect(isBoughtOpen(s, key, 'l1')).toBe(true)
    expect(isBoughtOpen(s, key, 'l2')).toBe(false)
    setBoughtOpen(s, key, 'l2', true)
    setBoughtOpen(s, key, 'l1', false)
    expect(isBoughtOpen(s, key, 'l1')).toBe(false)
    expect(isBoughtOpen(s, key, 'l2')).toBe(true)
    expect(JSON.parse(s.data.get(key)!)).toEqual(['l2'])
  })

  it('treats a damaged value as all closed', () => {
    const s = store()
    s.data.set(key, '{"not":"a list"}')
    expect(isBoughtOpen(s, key, 'l1')).toBe(false)
    setBoughtOpen(s, key, 'l1', true)
    expect(JSON.parse(s.data.get(key)!)).toEqual(['l1'])
  })

  it('is kept per household', () => {
    expect(boughtOpenKey('h1')).not.toBe(boughtOpenKey('h2'))
  })
})

describe('arrivalOf', () => {
  const insert = (record: Record<string, unknown>, table = 'list_items', type = 'INSERT') => ({ table, type, row_id: record.id, record })
  const line = { id: 'i1', added_by: 'jonas', plan_id: null }

  it('names the member who typed a new line', () => {
    expect(arrivalOf(insert(line), 'me')).toEqual({ id: 'i1', by: 'jonas' })
  })

  it('leaves out own lines, plan lines, updates and lists', () => {
    expect(arrivalOf(insert({ ...line, added_by: 'me' }), 'me')).toBeNull()
    expect(arrivalOf(insert({ ...line, plan_id: 'p1' }), 'me')).toBeNull()
    expect(arrivalOf(insert({ ...line, added_by: null }), 'me')).toBeNull()
    expect(arrivalOf(insert(line, 'list_items', 'UPDATE'), 'me')).toBeNull()
    expect(arrivalOf(insert(line, 'shopping_lists'), 'me')).toBeNull()
  })

  it('waits until it knows who this member is', () => {
    expect(arrivalOf(insert(line), null)).toBeNull()
    expect(arrivalOf(null, 'me')).toBeNull()
  })
})
