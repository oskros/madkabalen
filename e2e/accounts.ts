import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { API_URL, LOCAL, LOCAL_WIPE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, USERS_FILE, WIPE_COMMAND, type TestUser } from './env'

type Account = { key: TestUser; email: string; password: string; id: string }
type UsersFile = { household_id: string; users: Account[] }

export function accounts(): UsersFile {
  if (!existsSync(USERS_FILE)) throw new Error(`No test users at ${USERS_FILE}. Run the provisioning script in the private repo first.`)
  return JSON.parse(readFileSync(USERS_FILE, 'utf8')) as UsersFile
}

export type SignedIn = { client: SupabaseClient; storage: Map<string, string> }

export async function signIn(user: TestUser): Promise<SignedIn> {
  if (LOCAL) throw new Error('signIn talks to live auth; E2E_TARGET=local uses the local copy\'s own sessions')
  const account = accounts().users.find((u) => u.key === user)
  if (!account) throw new Error(`${user} is missing from ${USERS_FILE}`)
  const storage = new Map<string, string>()
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: 'pkce',
      autoRefreshToken: false,
      storage: {
        getItem: (k) => storage.get(k) ?? null,
        setItem: (k, v) => void storage.set(k, v),
        removeItem: (k) => void storage.delete(k),
      },
    },
  })
  const { data, error } = await client.auth.signInWithPassword({ email: account.email, password: account.password })
  if (error) throw new Error(`${user} could not sign in: ${error.message}`)
  if (data.user?.id !== account.id) throw new Error(`${user} signed in as an unexpected user`)
  return { client, storage }
}

/** A Supabase client acting as `user`, on whichever database the suite runs against. */
export async function memberClient(user: TestUser): Promise<SupabaseClient> {
  if (!LOCAL) return (await signIn(user)).client
  const account = accounts().users.find((u) => u.key === user)!
  const { localSession } = await import('./perf/target')
  const { access_token } = await localSession(account.id, account.email)
  return createClient(API_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${access_token}` } } })
}

export async function spentMicroUsd(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.rpc('my_llm_budget')
  if (error) throw new Error(error.message)
  return Number((data as { spent_micro_usd: number }[])[0]?.spent_micro_usd ?? 0)
}

export function wipe() {
  if (LOCAL && (WIPE_COMMAND.length !== 1 || WIPE_COMMAND[0] !== LOCAL_WIPE)) throw new Error('E2E_TARGET=local wipes only the local copy')
  execFileSync(WIPE_COMMAND[0], WIPE_COMMAND.slice(1), { stdio: 'inherit' })
}
