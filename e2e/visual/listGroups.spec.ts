import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.LIST_GROUP_SHOTS
const SHOT_NAME = process.env.LIST_GROUP_SHOT_NAME ?? 'list-groups'

const LINES: [string, string | null, number, string][] = [
  ['løg', null, 4, 'stk'],
  ['skalotteløg', null, 100, 'g'],
  ['pastinakker', null, 125, 'g'],
  ['persille', null, 1, 'bundt'],
  ['crisp salat', 'salat', 1, 'stk'],
  ['icebergsalat', 'salat', 1, 'stk'],
  ['spinat', null, 150, 'g'],
  ['champignon', 'svampe', 200, 'g'],
  ['østershatte', 'svampe', 75, 'g'],
  ['tomater', null, 4, 'stk'],
]

function withFamilies(w: World) {
  const base = w.tables.list_items.find((i) => i.list_id === 'l-indkob')!
  w.tables.list_items = [
    ...w.tables.list_items.filter((i) => i.list_id !== 'l-indkob'),
    ...LINES.map(([name, family, qty, unit], n): Row => ({
      ...base, id: `fam-${n}`, name, key: name, category: 'vegetable', family, qty, unit, position: n, checked_at: null, checked_by: null,
    })),
  ]
}

const family = (page: Page, label: string) => page.locator('li.family').filter({ hasText: label })

test.use({ viewport: { width: 412, height: 915 } })

test('a suggested group of kinds reads as one block, with Køb én slags below its rows', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors } = await boot(page, { tweak: withFamilies, hash: '#lister/l-indkob' }, false)
  const salat = family(page, 'Salat')
  await expect(salat.getByRole('checkbox', { name: 'icebergsalat' })).toBeVisible()
  await expect(family(page, 'Svampe').getByRole('checkbox', { name: 'østershatte' })).toBeVisible()

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true })
    await page.getByRole('checkbox', { name: 'persille' }).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.screenshot({ path: join(SHOTS, `${SHOT_NAME}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
  }

  const merge = salat.getByRole('button', { name: 'Køb én slags' })
  const lastRow = salat.getByRole('checkbox', { name: 'icebergsalat' })
  const [mergeBox, rowBox] = [await merge.boundingBox(), await lastRow.boundingBox()]
  expect(mergeBox!.y).toBeGreaterThan(rowBox!.y + rowBox!.height)
  expect(mergeBox!.height).toBeGreaterThanOrEqual(44)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
