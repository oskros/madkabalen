import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { signIn, spentMicroUsd, wipe } from './accounts'
import { AUTH_DIR, LOCAL, USERS } from './env'

async function sousCost() {
  const file = join(AUTH_DIR, 'spent-before.json')
  if (!existsSync(file)) return
  const before = JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>
  let total = 0
  for (const user of USERS) total += (await spentMicroUsd((await signIn(user)).client)) - (before[user] ?? 0)
  console.log(`Sous cost this run: $${(total / 1e6).toFixed(4)}`)
}

export default async function globalTeardown() {
  try {
    if (!LOCAL) await sousCost()
  } finally {
    wipe()
  }
}
