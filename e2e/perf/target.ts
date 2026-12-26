import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OUTPUT_DIR, SUPABASE_URL } from '../env.ts'

export type Target = 'local' | 'live'

export const LOCAL_REST_PORT = 54430
export const LOCAL_API_PORT = 54440
export const LOCAL_APP_PORT = 4174
export const LOCAL_API = `http://127.0.0.1:${LOCAL_API_PORT}`
export const LOCAL_ORIGIN = `http://127.0.0.1:${LOCAL_APP_PORT}`
export const LIVE_ORIGIN = 'https://oskros.github.io'
export const PERF_STATE_DIR = process.env.PERF_STATE_DIR ?? join(OUTPUT_DIR, 'perf')

export const target = (): Target => (process.env.PERF_TARGET === 'live' ? 'live' : 'local')

export const origin = (t: Target) => (t === 'live' ? LIVE_ORIGIN : LOCAL_ORIGIN)
export const appUrl = (t: Target) => `${origin(t)}/madkabalen/`
export const apiUrl = (t: Target) => (t === 'live' ? SUPABASE_URL : LOCAL_API)

/** supabase-js keeps the session under sb-<first label of the API host>-auth-token. */
export const storageKey = (t: Target) => `sb-${new URL(apiUrl(t)).hostname.split('.')[0]}-auth-token`

/** A session for the local PostgREST, signed with the perf containers' own secret, valid for a day. */
export async function localSession(userId: string, email: string) {
  const file = join(PERF_STATE_DIR, 'jwt-secret')
  if (!existsSync(file)) throw new Error(`No ${file}. Run e2e/perf/local-db.sh restore first.`)
  const secret = readFileSync(file, 'utf8').trim()
  const now = Math.floor(Date.now() / 1000)
  const url64 = (b: Uint8Array) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const enc = (o: object) => url64(new TextEncoder().encode(JSON.stringify(o)))
  const body = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: userId, email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 86_400, session_id: 'perf' })}`
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const token = `${body}.${url64(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))))}`
  return {
    access_token: token,
    refresh_token: 'perf-local',
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: now + 86_400,
    user: { id: userId, aud: 'authenticated', role: 'authenticated', email, app_metadata: { provider: 'email' }, user_metadata: {} },
  }
}
