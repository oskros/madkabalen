import type { Page, Route, WebSocketRoute } from '@playwright/test'
import { MOCK_URL, NOW, USER, type World } from './world'

type Row = Record<string, unknown>

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

function literal(v: string): unknown {
  if (v === 'null') return null
  if (v === 'true') return true
  if (v === 'false') return false
  return v.replace(/^"(.*)"$/, '$1')
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number') return a - Number(b)
  return String(a).localeCompare(String(b))
}

function matches(row: Row, column: string, expr: string): boolean {
  if (expr.startsWith('not.')) return !matches(row, column, expr.slice(4))
  const dot = expr.indexOf('.')
  const op = expr.slice(0, dot)
  const raw = expr.slice(dot + 1)
  const value = row[column]
  switch (op) {
    case 'eq': return value !== null && value !== undefined && compare(value, literal(raw)) === 0
    case 'neq': return compare(value, literal(raw)) !== 0
    case 'gt': return value !== null && value !== undefined && compare(value, raw) > 0
    case 'gte': return value !== null && value !== undefined && compare(value, raw) >= 0
    case 'lt': return value !== null && value !== undefined && compare(value, raw) < 0
    case 'lte': return value !== null && value !== undefined && compare(value, raw) <= 0
    case 'is': return literal(raw) === null ? value === null || value === undefined : value === literal(raw)
    case 'in': return raw.replace(/^\(|\)$/g, '').split(',').map((s) => literal(s)).some((v) => v === value || String(v) === String(value))
    default: throw new Error(`mock PostgREST: unsupported operator ${op}`)
  }
}

function orMatches(row: Row, group: string): boolean {
  return group.replace(/^\(|\)$/g, '').split(',').some((part) => {
    const [column, ...rest] = part.split('.')
    return matches(row, column, rest.join('.'))
  })
}

function query(rows: Row[], params: URLSearchParams): Row[] {
  let out = rows.filter((row) => [...params].every(([key, expr]) => {
    if (RESERVED.has(key)) return true
    if (key === 'or') return orMatches(row, expr)
    return matches(row, key, expr)
  }))
  const order = params.get('order')
  if (order) {
    const keys = order.split(',').map((o) => o.split('.'))
    out = [...out].sort((a, b) => {
      for (const [column, dir] of keys) {
        const c = compare(a[column] ?? '', b[column] ?? '')
        if (c) return dir === 'desc' ? -c : c
      }
      return 0
    })
  }
  return slice(out, params)
}

function slice<T>(rows: T[], params: URLSearchParams): T[] {
  const offset = Number(params.get('offset') ?? 0)
  const limit = params.get('limit')
  return rows.slice(offset, limit === null ? undefined : offset + Number(limit))
}

export type StoredFile = { body: Uint8Array; type: string }

/** The file part of a storage-js upload, which sends a Blob as multipart form data. */
function uploadedFile(body: Uint8Array, contentType: string): StoredFile {
  const boundary = /boundary=([^;]+)/.exec(contentType)?.[1]
  if (!boundary) return { body, type: contentType }
  for (const part of Buffer.from(body).toString('latin1').split(`--${boundary}`)) {
    const head = part.indexOf('\r\n\r\n')
    if (head < 0 || !/filename=/.test(part.slice(0, head))) continue
    const type = /content-type:\s*([^\r\n]+)/i.exec(part.slice(0, head))?.[1] ?? 'application/octet-stream'
    return { body: Buffer.from(part.slice(head + 4, part.length - 2), 'latin1'), type }
  }
  return { body, type: contentType }
}

/** Answers every Supabase call of the app from `world`, so the app runs with no network and no live database. */
export async function mockBackend(page: Page, world: World): Promise<{ unknown: Set<string>; tables: Record<string, Row[]>; files: Map<string, StoredFile>; broadcast: (topic: string, event: string, payload: Row) => boolean }> {
  const unknown = new Set<string>()
  const files = new Map<string, StoredFile>(Object.entries(world.files ?? {}).map(([k, v]) => [k, { body: Buffer.from(v.body), type: v.type }]))
  let signed = 0
  const tables = structuredClone(world.tables)
  let ids = 0

  const json = (route: Route, body: unknown, status = 200, headers: Record<string, string> = {}) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body) })

  const rest = async (route: Route, path: string, params: URLSearchParams) => {
    const req = route.request()
    const method = req.method()
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const answer = (rows: Row[] | unknown) => {
      if (!single || !Array.isArray(rows)) return json(route, rows)
      if (rows.length === 1) return json(route, rows[0])
      return json(route, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }, 406)
    }

    if (path.startsWith('rpc/')) {
      const name = path.slice(4)
      const rpc = world.rpc[name]
      if (rpc === undefined) {
        unknown.add(`rpc ${name}`)
        return json(route, null)
      }
      const args = req.postDataJSON?.() ?? Object.fromEntries(params)
      const result = typeof rpc === 'function' ? rpc(args ?? {}, tables) : rpc
      return answer(Array.isArray(result) ? slice(result, params) : result)
    }

    const table = tables[path]
    if (!table) {
      unknown.add(`table ${path}`)
      return answer([])
    }
    if (method === 'GET' || method === 'HEAD') {
      const rows = query(table, params)
      return answer(rows)
    }
    if (method === 'POST') {
      const body = req.postDataJSON() as Row | Row[]
      const added = (Array.isArray(body) ? body : [body]).map((r): Row => ({ id: `gen-${++ids}`, created_at: NOW.toISOString(), user_id: USER.id, ...world.defaults?.[path], ...r }))
      const conflict = params.get('on_conflict')?.split(',')
      for (const row of added) {
        const same = conflict ? table.findIndex((t) => conflict.every((c) => t[c] === row[c])) : table.findIndex((t) => t.id === row.id)
        if (same >= 0) table[same] = { ...table[same], ...row }
        else table.push(row)
      }
      return answer(added)
    }
    if (method === 'PATCH') {
      const patch = req.postDataJSON() as Row
      const hit = query(table, params)
      hit.forEach((r) => Object.assign(r, patch))
      return answer(hit)
    }
    if (method === 'DELETE') {
      const hit = new Set(query(table, params))
      tables[path] = table.filter((r) => !hit.has(r))
      return answer([...hit])
    }
    unknown.add(`${method} ${path}`)
    return answer([])
  }

  const storage = async (route: Route, path: string) => {
    const req = route.request()
    const method = req.method()
    const sign = /^object\/sign\/(.+)$/.exec(path)
    if (sign && method === 'POST') return json(route, { signedURL: `/object/sign/${encodeURI(sign[1])}?token=t${++signed}` })
    if (sign && method === 'GET') {
      const file = files.get(sign[1])
      if (!file) return json(route, { error: 'not_found' }, 400)
      return route.fulfill({ status: 200, contentType: file.type, headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(file.body) as never })
    }
    const object = /^object\/(.+)$/.exec(path)
    if (object && method === 'POST') {
      files.set(object[1], uploadedFile(new Uint8Array(req.postDataBuffer() ?? []), req.headers()['content-type'] ?? ''))
      return json(route, { Id: `obj-${files.size}`, Key: object[1] })
    }
    if (object && method === 'DELETE') {
      const gone = ((req.postDataJSON() as { prefixes: string[] }).prefixes ?? []).filter((p) => files.delete(`${object[1]}/${p}`))
      return json(route, gone.map((name) => ({ name })))
    }
    unknown.add(`${method} storage ${path}`)
    return json(route, {}, 404)
  }

  await page.route(`${MOCK_URL}/**`, async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (path.startsWith('/rest/v1/')) return rest(route, path.slice('/rest/v1/'.length), url.searchParams)
    if (path === '/auth/v1/user') return json(route, USER)
    if (path === '/auth/v1/token') return json(route, world.session)
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 })
    if (path === '/functions/v1/chat/transcribe') return json(route, {})
    if (path.startsWith('/storage/v1/')) return storage(route, decodeURIComponent(path.slice('/storage/v1/'.length)))
    unknown.add(`${route.request().method()} ${path}`)
    return json(route, {}, 404)
  })

  const joined: { ws: WebSocketRoute; topic: string; joinRef: string | null; array: boolean }[] = []
  await page.routeWebSocket(/\/realtime\/v1\//, (ws) => {
    ws.onMessage((message) => {
      const msg = JSON.parse(String(message))
      if (Array.isArray(msg)) {
        const [joinRef, ref, topic, event] = msg
        if (event === 'phx_join') joined.push({ ws, topic, joinRef, array: true })
        if (event === 'phx_join' || event === 'heartbeat' || event === 'access_token') ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
      } else if (msg.event === 'phx_join' || msg.event === 'heartbeat' || msg.event === 'access_token') {
        if (msg.event === 'phx_join') joined.push({ ws, topic: msg.topic, joinRef: msg.join_ref, array: false })
        ws.send(JSON.stringify({ topic: msg.topic, event: 'phx_reply', ref: msg.ref, join_ref: msg.join_ref, payload: { status: 'ok', response: {} } }))
      }
    })
  })

  /** Sends a Broadcast `event` to every channel the page joined on `topic`, as the database triggers do. */
  const broadcast = (topic: string, event: string, payload: Row) => {
    const body = { type: 'broadcast', event, payload }
    for (const j of joined.filter((x) => x.topic === `realtime:${topic}`)) {
      j.ws.send(JSON.stringify(j.array ? [j.joinRef, null, j.topic, 'broadcast', body] : { topic: j.topic, event: 'broadcast', ref: null, join_ref: j.joinRef, payload: body }))
    }
    return joined.some((x) => x.topic === `realtime:${topic}`)
  }

  await page.route(/^https:\/\/img\.visual\.test\//, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: world.image(new URL(route.request().url()).pathname) }))

  return { unknown, tables, files, broadcast }
}
