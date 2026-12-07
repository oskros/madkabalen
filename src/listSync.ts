import type { ListItem, ShoppingList } from './shoppingLists'

export type Table = 'shopping_lists' | 'list_items'

export type Op =
  | { type: 'insert'; table: Table; id: string; row: Record<string, unknown> }
  | { type: 'update'; table: Table; id: string; patch: Record<string, unknown> }
  | { type: 'delete'; table: Table; id: string }
  | { type: 'rpc'; table: Table; id: string; fn: string; args: Record<string, unknown>; patch: Record<string, unknown> }

export type Data = { lists: ShoppingList[]; items: ListItem[] }

export const emptyData: Data = { lists: [], items: [] }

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

export function forgetLists(storage: Pick<Storage, 'length' | 'key' | 'removeItem'> = localStorage) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => Boolean(k?.match(/^madplan-(lists|people):/)))
  keys.forEach((k) => storage.removeItem(k))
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
