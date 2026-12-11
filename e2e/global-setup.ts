import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { accounts, signIn, spentMicroUsd, wipe } from './accounts'
import { AUTH_DIR, authFile, onboardedKey, ORIGIN, USERS } from './env'

export default async function globalSetup() {
  wipe()
  mkdirSync(AUTH_DIR, { recursive: true })
  const spent: Record<string, number> = {}
  for (const user of USERS) {
    const { client, storage } = await signIn(user)
    storage.set(onboardedKey(accounts().users.find((u) => u.key === user)!.id), '2026-01-01T00:00:00Z')
    const state = { cookies: [], origins: [{ origin: ORIGIN, localStorage: [...storage].map(([name, value]) => ({ name, value })) }] }
    writeFileSync(authFile(user), JSON.stringify(state), { mode: 0o600 })
    spent[user] = await spentMicroUsd(client)
  }
  writeFileSync(join(AUTH_DIR, 'spent-before.json'), JSON.stringify(spent))
}
