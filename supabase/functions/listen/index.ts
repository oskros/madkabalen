import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import type { UserDb } from '../chat/handler.ts'
import { ORIGINS } from '../_shared/origins.ts'
import { jwtFrom, LISTEN_PROTOCOL, listen, LIVE_URL, type ListenDeps, type Sock } from './relay.ts'

function logError(what: string, e: unknown) {
  const err = (e && typeof e === 'object' ? e : {}) as { code?: unknown; status?: unknown; name?: unknown }
  console.error(what, String(err.code ?? err.status ?? err.name ?? ''))
}

const deps: ListenDeps = {
  clients: (auth) => ({
    userDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }) as unknown as UserDb,
    adminDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!) as unknown as UserDb,
  }),
  openaiKey: Deno.env.get('VOICE_LIVE') === 'off' ? undefined : Deno.env.get('OPENAI_API_KEY'),
  upstream: (key) => new WebSocket(LIVE_URL, ['realtime', `openai-insecure-api-key.${key}`]) as unknown as Sock,
  logError,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id as number),
}

Deno.serve((req) => {
  if ((req.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') return new Response(null, { status: 426 })
  if (!ORIGINS.includes(req.headers.get('Origin') ?? '')) return new Response(null, { status: 403 })
  const protocols = (req.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((p) => p.trim())
  if (!protocols.includes(LISTEN_PROTOCOL)) return new Response(null, { status: 400 })
  const { socket, response } = Deno.upgradeWebSocket(req, { protocol: LISTEN_PROTOCOL })
  socket.binaryType = 'arraybuffer'
  const done = listen(socket as unknown as Sock, jwtFrom(protocols), deps)
  ;(globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(done)
  return response
})
