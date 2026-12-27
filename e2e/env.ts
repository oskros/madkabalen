import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SUPABASE_URL = 'https://mckplqjcyebhvztwxccp.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_9kPUgMPDWHU0xKqYTRXcMg__3wBH1bT'
export const VAPID_PUBLIC_KEY = 'BG38mS6wwn-qngjizKYVtQxmfd-6fWYDBTF82YzLU7Qz9OHdcSfrB-ywcN7WLk6fsKo4w_Ajpy7UhPclDCAjqgw'

/**
 * E2E_TARGET=local runs the suite against the plan timing harness's private copy of live (e2e/perf/local-db.sh) through
 * its proxy, with sessions signed by the copy's own secret: no live writes, but no realtime either.
 */
export const LOCAL = process.env.E2E_TARGET === 'local'
export const LOCAL_API_PORT = 54440
export const API_URL = LOCAL ? `http://127.0.0.1:${LOCAL_API_PORT}` : SUPABASE_URL

export const PORT = 4173
export const ORIGIN = `http://localhost:${PORT}`
export const BASE_URL = `${ORIGIN}/madkabalen/`

export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const AUTH_DIR = join(ROOT, 'e2e', '.auth')
export const OUTPUT_DIR = join(ROOT, 'e2e-output')

export const USERS = ['e2e-1', 'e2e-2'] as const
export type TestUser = (typeof USERS)[number]
export const authFile = (user: TestUser) => join(AUTH_DIR, `${user}.json`)

const privateRepo = process.env.MADPLAN_PRIVATE_REPO ?? join(homedir(), 'code', 'oar_configs')
export const USERS_FILE = process.env.E2E_USERS_FILE ?? join(privateRepo, '.private', 'madplan-e2e-users.json')

export const LOCAL_WIPE = join(ROOT, 'e2e', 'perf', 'wipe-local.sh')
const LIVE_WIPE = [
  join(privateRepo, '.venv', 'bin', 'python'),
  join(privateRepo, 'scripts', 'meal-plans', 'e2e', 'wipe.py'),
]
export const WIPE_COMMAND = LOCAL ? [LOCAL_WIPE] : process.env.E2E_WIPE_CMD?.split(' ') ?? LIVE_WIPE
