/**
 * Stands in for the Supabase gateway in front of the local perf PostgREST: /rest/v1 goes to PostgREST, auth answers
 * only "who am I" from the token, realtime is refused. Run: node e2e/perf/proxy.mjs LISTEN_PORT POSTGREST_PORT
 */
import { createServer, request, Agent } from 'node:http'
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

function forward(req, res, url) {
  const upstream = request({
    host: '127.0.0.1',
    port: LOCAL_REST_PORT,
    method: req.method,
    path: url.slice('/rest/v1'.length),
    headers: { ...req.headers, host: `127.0.0.1:${LOCAL_REST_PORT}` },
    agent,
  }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.headers)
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
    if (!wait) return void forward(req, res, url)
    const body = []
    req.on('data', (c) => body.push(c))
    req.on('end', () => setTimeout(() => {
      const { Readable } = Readable_
      const r = Object.assign(Readable.from(body), { method: req.method, headers: req.headers })
      forward(r, res, url)
    }, wait))
    return
  }
  cors(req, res)
  if (req.method === 'OPTIONS') return void res.writeHead(204).end()
  if (url.startsWith('/auth/v1/user')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return void res.end(JSON.stringify(userFromToken(req.headers.authorization)))
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ message: `not served locally: ${url.split('?')[0]}` }))
})

server.on('upgrade', (_req, socket) => socket.destroy())
server.listen(LOCAL_API_PORT, '127.0.0.1', () => console.log(`perf proxy on http://127.0.0.1:${LOCAL_API_PORT}`))
