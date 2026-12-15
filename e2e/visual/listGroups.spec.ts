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

const settleFrame = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

async function shoot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.getByRole('checkbox', { name: 'persille' }).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await settleFrame(page)
  await page.screenshot({ path: join(SHOTS, `${SHOT_NAME}-${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

const toast = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('button', { name: 'Fortryd' }) })

const lines = (tables: Record<string, Row[]>, family: string) => tables.list_items.filter((i) => i.family === family)

test('a suggested group of kinds shows Saml and ✕ in its heading, with no hint and no button below', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors } = await boot(page, { tweak: withFamilies, hash: '#lister/l-indkob' }, false)
  const salat = family(page, 'Salat')
  await expect(salat.getByRole('checkbox', { name: 'icebergsalat' })).toBeVisible()
  await expect(family(page, 'Svampe').getByRole('checkbox', { name: 'østershatte' })).toBeVisible()
  await expect(salat.locator('p')).toHaveCount(0)
  await shoot(page, 'card', dark)

  const head = salat.locator('.family-head')
  const merge = head.getByRole('button', { name: 'Saml' })
  const keep = head.getByRole('button', { name: 'Behold hver for sig' })
  await expect(merge).toBeVisible()
  await expect(keep).toBeVisible()
  const firstRow = await salat.getByRole('checkbox', { name: 'crisp salat' }).boundingBox()
  for (const b of [merge, keep]) {
    const box = (await b.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(firstRow!.y)
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? null, [box.x + box.width / 2, box.y + box.height / 2 - 22])
    expect(hit, 'tap target reaches 44 px').toBe(await b.textContent())
    const below = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? null, [box.x + box.width / 2, box.y + box.height / 2 + 21])
    expect(below, 'tap target reaches 44 px').toBe(await b.textContent())
  }

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('✕ keeps the kinds apart as ordinary rows, Fortryd brings the group back, and the no is stored for the whole family', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withFamilies, hash: '#lister/l-indkob' }, false)
  const salat = family(page, 'Salat')
  await expect(salat).toBeVisible()

  await salat.getByRole('button', { name: 'Behold hver for sig' }).click()
  await expect(toast(page)).toContainText('Salat hver for sig.')
  await expect(family(page, 'Salat')).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'icebergsalat' })).toBeVisible()
  await expect(family(page, 'Svampe')).toBeVisible()
  await expect.poll(() => lines(tables, 'salat').map((i) => i.kept_apart)).toEqual([true, true])
  await shoot(page, 'undo-toast', dark)

  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(family(page, 'Salat')).toBeVisible()
  await expect.poll(() => lines(tables, 'salat').map((i) => i.kept_apart)).toEqual([false, false])

  await family(page, 'Salat').getByRole('button', { name: 'Behold hver for sig' }).click()
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 })
  await expect(family(page, 'Salat')).toHaveCount(0)
  await shoot(page, 'dismissed', dark)

  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'icebergsalat' })).toBeVisible()
  await expect(family(page, 'Svampe')).toBeVisible()
  await expect(family(page, 'Salat')).toHaveCount(0)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('Saml buys one kind, and Fortryd puts every line back as it was', async ({ page }) => {
  const { unknown, errors, tables } = await boot(page, { tweak: withFamilies, hash: '#lister/l-indkob' }, false)
  await family(page, 'Salat').getByRole('button', { name: 'Saml' }).click()
  const pick = page.getByRole('dialog', { name: /^Køb én slags/ })
  await pick.getByRole('button', { name: /^icebergsalat/ }).click()
  await expect(toast(page)).toContainText('Køber icebergsalat.')
  await expect(page.getByRole('checkbox', { name: 'crisp salat' })).toHaveCount(0)
  await expect.poll(() => lines(tables, 'salat').map((i) => i.merged_into_key)).toEqual(['icebergsalat', null])

  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(family(page, 'Salat').getByRole('button', { name: 'Saml' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'crisp salat' })).toBeVisible()
  await expect.poll(() => lines(tables, 'salat').map((i) => [i.merged_into_key, i.merged_into_name])).toEqual([[null, null], [null, null]])

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
