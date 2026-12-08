import { test } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { OUTPUT_DIR } from './env'

export function observe(name: string, rows: unknown[]) {
  const info = test.info()
  const file = join(OUTPUT_DIR, 'observed', info.project.name, `${basename(info.file).replace(/\.spec\.ts$/, '')}.json`)
  mkdirSync(dirname(file), { recursive: true })
  const all = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {}
  all[`${info.title} > ${name}`] = { at: new Date().toISOString(), rows }
  writeFileSync(file, JSON.stringify(all, null, 2))
}
