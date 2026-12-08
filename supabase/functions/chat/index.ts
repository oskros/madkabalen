import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { Refused, TooLong } from './agent.ts'
import { MAX_BODY } from './context.ts'
import { handle, type Cors, type Deps, type Reply, type UserDb } from './handler.ts'
import { handleVoice, isVoicePath } from './voice.ts'

const ORIGINS = ['https://oskros.github.io', 'http://localhost:5173', 'http://localhost:5180', 'http://localhost:4173']

function corsFor(req: Request): Cors {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

const jsonWith = (cors: Cors): Reply => (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = jsonWith(cors)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (isVoicePath(req.url)) {
    try {
      return await handleVoice(req, json, { ...deps, openaiKey: Deno.env.get('OPENAI_API_KEY'), fetch })
    } catch (e) {
      logError('transcription failed', e)
      return json(500, { error: 'Det gik galt. Prøv igen.' })
    }
  }
  if (req.method !== 'POST') return json(405, { error: 'Kun POST.' })
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) return json(413, { error: 'Beskeden er for lang.' })
  try {
    return await handle(req, cors, json, deps)
  } catch (e) {
    logError('chat failed', e)
    const f = failure(e)
    return json(f.status, { error: f.error })
  }
})

function logError(what: string, e: unknown) {
  const err = (e && typeof e === 'object' ? e : {}) as { name?: unknown; code?: unknown; status?: unknown; message?: unknown }
  console.error(what, String(err.code ?? err.status ?? err.name ?? ''), typeof err.message === 'string' ? err.message.slice(0, 300) : String(e).slice(0, 300))
}

function failure(e: unknown): { status: number; error: string } {
  if (e instanceof TooLong) return { status: 422, error: 'Der er for meget at læse for Sous.' }
  if (e instanceof Refused) return { status: 422, error: 'Sous ville ikke svare på det. Prøv at skrive det anderledes.' }
  if (e instanceof Anthropic.RateLimitError) return { status: 503, error: 'Sous har travlt. Prøv igen om lidt.' }
  if (e instanceof Anthropic.AuthenticationError) return { status: 500, error: 'Sous er ikke sat op endnu.' }
  if (e instanceof Anthropic.APIError) return { status: 502, error: 'Sous svarede ikke. Prøv igen.' }
  return { status: 500, error: 'Det gik galt. Prøv at skrive det anderledes.' }
}

const deps: Deps = {
  clients: (auth) => ({
    userDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }) as unknown as UserDb,
    adminDb: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!) as unknown as UserDb,
  }),
  apiKey: Deno.env.get('ANTHROPIC_API_KEY'),
  model: (apiKey) => new Anthropic({ apiKey, maxRetries: 1 }) as unknown as ReturnType<Deps['model']>,
  failure,
  logError,
  waitUntil: (p) => (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(p),
}
