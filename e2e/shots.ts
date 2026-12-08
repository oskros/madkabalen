import type { Page, TestInfo } from '@playwright/test'
import { appendFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { OUTPUT_DIR } from './env'

export const SHOTS_DIR = join(OUTPUT_DIR, 'shots')
export const MANIFEST = join(SHOTS_DIR, 'manifest.jsonl')

const slug = (s: string) => s.normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase()

export type ShotOptions = { fullPage?: boolean; note?: string }
export type Shot = (name: string, options?: ShotOptions) => Promise<string>

export function shooter(page: Page, info: TestInfo, who = 'e2e-1'): Shot {
  let n = 0
  return async (name, options = {}) => {
    n += 1
    const spec = basename(info.file).replace(/\.spec\.ts$/, '')
    const file = join(SHOTS_DIR, info.project.name, spec, slug(info.title), `${who}-${String(n).padStart(2, '0')}-${slug(name)}.png`)
    mkdirSync(dirname(file), { recursive: true })
    await page.screenshot({ path: file, fullPage: options.fullPage ?? false, animations: 'disabled', caret: 'hide' })
    await info.attach(name, { path: file, contentType: 'image/png' })
    appendFileSync(MANIFEST, JSON.stringify({
      project: info.project.name,
      colorScheme: info.project.use.colorScheme,
      viewport: page.viewportSize(),
      spec,
      who,
      test: info.title,
      name,
      note: options.note ?? null,
      hash: new URL(page.url()).hash,
      file,
      at: new Date().toISOString(),
    }) + '\n')
    return file
  }
}
