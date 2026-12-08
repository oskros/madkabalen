import { test } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { OUTPUT_DIR } from './env'

export const OBSERVED_DIR = join(OUTPUT_DIR, 'observed')

/** Records what the UI showed, for the data review: e2e-output/observed/<project>/<spec>.json. */
export function observe(name: string, rows: unknown[]) {
  const info = test.info()
  const spec = basename(info.file).replace(/\.spec\.ts$/, '')
  const file = join(OBSERVED_DIR, info.project.name, `${spec}.json`)
  mkdirSync(dirname(file), { recursive: true })
  const all = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {}
  all[`${info.title} > ${name}`] = { test: info.title, name, at: new Date().toISOString(), rows }
  writeFileSync(file, JSON.stringify(all, null, 2))
}
