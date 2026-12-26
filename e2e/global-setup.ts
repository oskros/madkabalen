import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { accounts, signIn, spentMicroUsd, wipe } from './accounts'
import { AUTH_DIR, authFile, LOCAL, ORIGIN, USERS } from './env'
import { localSession, storageKey } from './perf/target'

export default async function globalSetup() {
  wipe()
  mkdirSync(AUTH_DIR, { recursive: true })
  if (LOCAL) {
    for (const user of USERS) {
      const account = accounts().users.find((u) => u.key === user)!
      const value = JSON.stringify(await localSession(account.id, account.email))
      const state = { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: storageKey('local'), value }] }] }
      writeFileSync(authFile(user), JSON.stringify(state), { mode: 0o600 })
    }
    return
  }
  const spent: Record<string, number> = {}
  for (const user of USERS) {
    const { client, storage } = await signIn(user)
    const state = { cookies: [], origins: [{ origin: ORIGIN, localStorage: [...storage].map(([name, value]) => ({ name, value })) }] }
    writeFileSync(authFile(user), JSON.stringify(state), { mode: 0o600 })
    spent[user] = await spentMicroUsd(client)
  }
  writeFileSync(join(AUTH_DIR, 'spent-before.json'), JSON.stringify(spent))
}
