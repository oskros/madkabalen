import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SUBSTITUTE_SHOTS

const LAKS_NOTE = 'Mildere, lysere og lidt mindre fed; mindre fileter, kortere tid.'
const PECORINO_NOTE = 'Fåremælk; saltere og skarpere, så smag til med salt.'

function withSubstitutes(w: World) {
  w.rpc.recipe_substitutes = [{ idx: 0, ingredient: 'laks', substitute: 'ørred', name: 'ørred', note: LAKS_NOTE }]
  w.rpc.substitute_options = [
    { ingredient: 'parmesan', substitute: 'pecorino', name: 'pecorino', list_name: 'pecorino', note: PECORINO_NOTE, ratio: null, from_units: null, to_unit: null },
    { ingredient: 'parmesan', substitute: 'grana padano', name: 'grana padano', list_name: 'grana padano', note: 'Mildere og kortere lagret; samme brug.', ratio: null, from_units: null, to_unit: null },
    { ingredient: 'gær', substitute: 'tørgær', name: 'tørgær', list_name: 'tørgær', note: null, ratio: 0.24, from_units: ['g'], to_unit: null },
  ]
  const first = w.tables.list_items.find((i) => i.list_id === 'l-indkob')!
  w.tables.list_items.push({ ...first, id: 'i-parmesan', name: 'parmesan', key: 'parmesan', category: 'dairy', qty: 100, unit: 'g', position: 0.5 })
  w.tables.list_items.push({ ...first, id: 'i-gaer', name: 'gær', key: 'gær', category: 'dairy', qty: 50, unit: 'g', position: 0.6 })
}

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(page: Page, info: TestInfo, name: string, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? '412' : '1280'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a recipe line offers its substitute and shows the note on tap', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withSubstitutes, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const swap = sheet.getByRole('button', { name: 'eller ørred' })
  await expect(swap).toBeVisible()
  await expect(sheet.locator('.ing-swap')).toHaveCount(1)
  await expect(sheet.getByText(LAKS_NOTE)).toHaveCount(0)
  await swap.click()
  await expect(swap).toHaveAttribute('aria-expanded', 'true')
  await expect(sheet.getByText(LAKS_NOTE)).toBeVisible()
  await settled()
  await shot(page, info, 'recipe-line', sheet.locator('section.ing'))
  await swap.click()
  await expect(sheet.getByText(LAKS_NOTE)).toHaveCount(0)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a list line with a substitute is marked, and Ret vare swaps it and back', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withSubstitutes, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  await expect(row('parmesan').getByRole('img', { name: 'Kan erstattes' })).toBeVisible()
  await expect(row('Mælk').getByRole('img', { name: 'Kan erstattes' })).toHaveCount(0)
  await expect(page.locator('.row-swap')).toHaveCount(2)
  await shot(page, info, 'list-mark')

  await row('parmesan').locator('.item-text').click()
  const sheet = dialog(page)
  await expect(sheet.getByText('Kan erstattes med')).toBeVisible()
  await expect(sheet.getByText(PECORINO_NOTE)).toBeVisible()
  await shot(page, info, 'ret-vare')
  await sheet.getByRole('button', { name: 'Byt til pecorino' }).click()
  await expect(page.getByText('Køber 100 g pecorino.')).toBeVisible()
  await expect(row('pecorino')).toContainText('100 g')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-parmesan')?.merged_into_key).toBe('pecorino')

  await row('pecorino').locator('.item-text').click()
  await expect(dialog(page).getByRole('button', { name: 'Byt til parmesan' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Byt til pecorino' })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Byt til parmesan' }).click()
  await expect(row('parmesan')).toBeVisible()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-parmesan')?.merged_into_key).toBeNull()
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a swap with a sourced amount buys the substitute amount', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withSubstitutes, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  await row('gær').locator('.item-text').click()
  await dialog(page).getByRole('button', { name: 'Byt til tørgær' }).click()
  await expect(page.getByText('Køber 12 g tørgær.')).toBeVisible()
  await expect(row('tørgær')).toContainText('12 g')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-gaer')?.qty).toBe(50)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
