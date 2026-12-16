import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { ERRORS, handle, type Db, type Deps } from './handler.ts'
import type { Message } from './tagging.ts'

const ORIGINS = ['https://oskros.github.io', 'http://localhost:5173', 'http://localhost:5180', 'http://localhost:4173']
const TIMEOUT_MS = 60_000

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

function logError(what: string, e: unknown) {
  const err = (e && typeof e === 'object' ? e : {}) as { name?: unknown; code?: unknown; status?: unknown; message?: unknown }
  console.error(what, String(err.code ?? err.status ?? err.name ?? ''), typeof err.message === 'string' ? err.message.slice(0, 300) : String(e).slice(0, 300))
}

const deps: Deps = {
  clients: (auth) => ({
    userDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }) as unknown as Db,
    adminDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!) as unknown as Db,
  }),
  apiKey: Deno.env.get('ANTHROPIC_API_KEY'),
  ask: (apiKey) => {
    const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS })
    return (p) => client.messages.create(p as unknown as Anthropic.MessageCreateParamsNonStreaming) as unknown as Promise<Message>
  },
  logError,
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    return await handle(req, json, deps)
  } catch (e) {
    logError('tagging failed', e)
    return json(500, { error: ERRORS.failed })
  }
})
