import type { ListItem, ShoppingList } from './shoppingLists'
import { SOURCES_KEY } from './sourceCache'
import { RECIPES_TAB_KEY } from './exploreLink'

export type Table = 'shopping_lists' | 'list_items'

export type Op =
  | { type: 'insert'; table: Table; id: string; row: Record<string, unknown> }
  | { type: 'update'; table: Table; id: string; patch: Record<string, unknown> }
  | { type: 'delete'; table: Table; id: string }
  | { type: 'rpc'; table: Table; id: string; fn: string; args: Record<string, unknown>; patch: Record<string, unknown> }

export type Data = { lists: ShoppingList[]; items: ListItem[] }

export const EMPTY_DATA: Data = { lists: [], items: [] }

function upsert<T extends { id: string }>(rows: T[], row: T): T[] {
  const i = rows.findIndex((r) => r.id === row.id)
  if (i === -1) return [...rows, row]
  const next = rows.slice()
  next[i] = row
  return next
}

function patchRows<T extends { id: string }>(rows: T[], id: string, patch: Record<string, unknown>): T[] {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
}

export function applyOp(data: Data, op: Op): Data {
  const key = op.table === 'shopping_lists' ? 'lists' : 'items'
  const rows = data[key] as { id: string }[]
  let next: { id: string }[]
  if (op.type === 'insert') next = rows.some((r) => r.id === op.id) ? rows : [...rows, { ...op.row, id: op.id }]
  else if (op.type === 'update' || op.type === 'rpc') next = patchRows(rows, op.id, op.patch)
  else next = rows.filter((r) => r.id !== op.id)
  return { ...data, [key]: next }
}

export function withQueue(server: Data, queue: Op[]): Data {
  return queue.reduce(applyOp, server)
}

type Payload = Record<string, unknown> | null

export function applyChange(data: Data, table: Table, event: 'INSERT' | 'UPDATE' | 'DELETE', row: Payload, old: Payload): Data {
  const key = table === 'shopping_lists' ? 'lists' : 'items'
  const rows = data[key] as { id: string }[]
  if (event === 'DELETE') return old?.id ? { ...data, [key]: rows.filter((r) => r.id !== old.id) } : data
  if (!row?.id) return data
  if (table === 'shopping_lists' && row.deleted_at) return { ...data, lists: data.lists.filter((l) => l.id !== row.id) }
  return { ...data, [key]: upsert(rows, row as unknown as { id: string }) }
}

export function isNetworkError(message: string, online: boolean): boolean {
  return !online || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(message)
}

export function isDuplicate(code: string | undefined): boolean {
  return code === '23505'
}

export function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

/** A change to a list or list item, as the database broadcasts it to each member allowed to see the row. RELOAD means the list was shared or made private, so which rows this member sees changed. */
export type Broadcast = { table: Table; type: 'INSERT' | 'UPDATE' | 'DELETE' | 'RELOAD'; row_id: string; record: Record<string, unknown> | null }

export function asksReload(msg: unknown): boolean {
  return (msg as Partial<Broadcast> | null)?.type === 'RELOAD'
}

export function applyBroadcast(data: Data, msg: unknown): Data {
  const m = msg as Partial<Broadcast> | null
  if (!m || (m.table !== 'shopping_lists' && m.table !== 'list_items')) return data
  if (m.type === 'DELETE') return applyChange(data, m.table, 'DELETE', null, { id: m.row_id })
  if (m.type === 'INSERT' || m.type === 'UPDATE') return applyChange(data, m.table, m.type, m.record ?? null, null)
  return data
}

/** A line another member typed onto a list, arriving live: its id and who added it. Plan lines and this member's own lines are not arrivals. */
export function arrivalOf(msg: unknown, me: string | null): { id: string; by: string } | null {
  const m = msg as Partial<Broadcast> | null
  const r = m?.record
  if (!me || !r || m.table !== 'list_items' || m.type !== 'INSERT') return null
  if (typeof r.id !== 'string' || typeof r.added_by !== 'string' || r.added_by === me || r.plan_id != null) return null
  return { id: r.id, by: r.added_by }
}

type Keys = Pick<Storage, 'length' | 'key'>

const keysMatching = (storage: Keys, pattern: RegExp) =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => Boolean(k?.match(pattern)))

/** Whether this device holds list changes not yet saved or a review not yet sent, which signing out would lose. */
export function hasUnsent(storage: Keys & Pick<Storage, 'getItem'> = localStorage): boolean {
  return keysMatching(storage, /^madplan-(review-draft|recipe-form):/).length > 0
    || keysMatching(storage, /^madplan-list-queue:/).some((k) => readQueue(storage, k).length > 0)
}

export function forgetLists(storage: Keys & Pick<Storage, 'removeItem'> = localStorage) {
  keysMatching(storage, /^madplan-(lists|people|list-queue|review-draft|recipe-form|household|plans|admin|menus|bought-open|shelves|browse|last-page):/).forEach((k) => storage.removeItem(k))
  storage.removeItem(SOURCES_KEY)
  storage.removeItem(RECIPES_TAB_KEY)
}

export const boughtOpenKey = (householdId: string) => `madplan-bought-open:${householdId}`

export function isBoughtOpen(storage: Pick<Storage, 'getItem'>, key: string, listId: string): boolean {
  const ids = readJson<unknown>(storage, key, [])
  return Array.isArray(ids) && ids.includes(listId)
}

export function setBoughtOpen(storage: Pick<Storage, 'getItem' | 'setItem'>, key: string, listId: string, open: boolean) {
  const ids = readJson<unknown>(storage, key, [])
  const rest = (Array.isArray(ids) ? ids : []).filter((id): id is string => typeof id === 'string' && id !== listId)
  storage.setItem(key, JSON.stringify(open ? [...rest, listId] : rest))
}

export function readJson<T>(storage: Pick<Storage, 'getItem'>, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function cacheable(data: Data): Data {
  return { lists: data.lists, items: data.items.filter((i) => i.cleared_at === null) }
}

export function readQueue(storage: Pick<Storage, 'getItem'>, key: string): Op[] {
  const queue = readJson<unknown>(storage, key, [])
  return Array.isArray(queue) ? (queue as Op[]) : []
}
