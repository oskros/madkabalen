/**
 * Stands in for the Supabase gateway in front of the local perf PostgREST: /rest/v1 goes to PostgREST, auth answers
 * only "who am I" from the token, realtime is refused. Run: node e2e/perf/proxy.mjs LISTEN_PORT POSTGREST_PORT
 */
import { createServer, request, Agent } from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as Readable_ from 'node:stream'

const [LOCAL_API_PORT, LOCAL_REST_PORT] = process.argv.slice(2).map(Number)

const agent = new Agent({ keepAlive: true, maxSockets: 64 })

function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*')
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
  res.setHeader('Access-Control-Expose-Headers', 'content-range, content-profile, x-total-count')
  res.setHeader('Access-Control-Max-Age', '86400')
}

function userFromToken(auth) {
  const token = auth?.replace(/^Bearer /, '') ?? ''
  const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString() || '{}')
  return { id: payload.sub, aud: 'authenticated', role: 'authenticated', email: payload.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date(0).toISOString() }
}

/** PERF_SERVER_DELAY: JSON of extra server wait in ms by path prefix after /rest/v1/ ('*' for the rest), a model of a slower server. */
const DELAYS = JSON.parse(process.env.PERF_SERVER_DELAY || '{}')
const delayFor = (path) => {
  const hit = Object.keys(DELAYS).filter((k) => k !== '*' && path.startsWith(k)).sort((a, b) => b.length - a.length)[0]
  return hit ? DELAYS[hit] : DELAYS['*'] ?? 0
}

/**
 * PERF_FIXED_DRAW: a directory. The first plan_candidates answer for each draw (POST /perf/draw/N) and request body is
 * kept there and replayed after, so two app builds draw from the same pools.
 */
const FIXED_DRAW = process.env.PERF_FIXED_DRAW || ''
if (FIXED_DRAW) mkdirSync(FIXED_DRAW, { recursive: true })
let draw = '0'
const fixedFile = (url, body) => (FIXED_DRAW && url.startsWith('/rest/v1/rpc/plan_candidates') ? join(FIXED_DRAW, `${createHash('sha1').update(draw).update(url).update(Buffer.concat(body)).digest('hex')}.json`) : null)

function replayOrForward(req, res, url, body) {
  const file = fixedFile(url, body)
  if (file && existsSync(file)) {
    cors(req, res)
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    return void res.end(readFileSync(file))
  }
  const { Readable } = Readable_
  const r = Object.assign(Readable.from(body), { method: req.method, headers: req.headers })
  forward(r, res, url, file)
}

function forward(req, res, url, keep = null) {
  const upstream = request({
    host: '127.0.0.1',
    port: LOCAL_REST_PORT,
    method: req.method,
    path: url.slice('/rest/v1'.length),
    headers: { ...req.headers, host: `127.0.0.1:${LOCAL_REST_PORT}` },
    agent,
  }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.headers)
    if (keep && up.statusCode === 200 && !up.headers['content-encoding']) {
      const got = []
      up.on('data', (c) => got.push(c))
      up.on('end', () => {
        const body = Buffer.concat(got)
        if (body.length) writeFileSync(keep, body)
      })
    }
    up.pipe(res)
  })
  upstream.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ message: e.message }))
  })
  req.pipe(upstream)
}

const server = createServer((req, res) => {
  const url = req.url ?? '/'
  if (url.startsWith('/rest/v1/')) {
    const wait = req.method === 'OPTIONS' ? 0 : delayFor(url.slice('/rest/v1/'.length))
    if (!wait && !FIXED_DRAW) return void forward(req, res, url)
    const body = []
    req.on('data', (c) => body.push(c))
    req.on('end', () => setTimeout(() => replayOrForward(req, res, url, body), wait))
    return
  }
  cors(req, res)
  if (req.method === 'OPTIONS') return void res.writeHead(204).end()
  if (url.startsWith('/perf/draw/')) {
    draw = url.slice('/perf/draw/'.length)
    return void res.writeHead(204).end()
  }
  if (url.startsWith('/auth/v1/user')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return void res.end(JSON.stringify(userFromToken(req.headers.authorization)))
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ message: `not served locally: ${url.split('?')[0]}` }))
})

server.on('upgrade', (_req, socket) => socket.destroy())
server.listen(LOCAL_API_PORT, '127.0.0.1', () => console.log(`perf proxy on http://127.0.0.1:${LOCAL_API_PORT}`))
