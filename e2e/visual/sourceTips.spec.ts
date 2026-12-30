import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SOURCE_TIP_SHOTS

const ID = 'laks-citron'
const NAME = 'Risskål med laks, agurk og ingefær'
const TIP = 'Rå fisk skal være helt frisk; frys den gerne i 48 timer først.'
const STEPS = [
  'Del risene mellem 4 skåle.',
  'Skær laksen i små tern uden skind og læg den i den ene side af hver skål. Læg agurk, gulerod og ingefær i hver sin bunke ved siden af.',
  'Top med forårsløg, koriander og en limebåd, og spis med det samme med soya ved siden af.',
]

function riceBowl(tips: string[]) {
  return (w: World) => {
    const row = w.tables.recipes.find((r) => r.id === ID)!
    Object.assign(row, {
      name: NAME, step_groups: null, step_kinds: null, instructions: STEPS, tips, servings: '4',
      ingredients: ['6 dl kogte, afkølede ris', '400 g laks uden skind', '1 agurk', '2 gulerødder', '1 stk ingefær', '3 forårsløg', '1 lime', '1 bundt koriander', 'soya']
        .map((item) => ({ item })),
    })
    for (const fn of ['recipe_cards', 'browse_recipes'] as const) {
      const rows = w.rpc[fn] as (args: Record<string, unknown>) => Record<string, unknown>[]
      w.rpc[fn] = (args) => rows(args).map((r) => (r.id === ID ? { ...r, name: NAME } : r))
    }
  }
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? '412' : '1280'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

async function openMethod(page: Page, tips: string[]) {
  const { unknown, errors, settled } = await boot(page, { tweak: riceBowl(tips), hash: '#opskrifter' }, false)
  await page.locator('.recipe-card', { hasText: NAME }).first().click()
  const method = dialog(page).locator('section.method')
  await expect(method.getByText(STEPS[0])).toBeVisible()
  return { method, unknown, errors, settled }
}

test("the source's tip shows under the steps, not numbered as one", async ({ page }, info) => {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  const { method, unknown, errors, settled } = await openMethod(page, [TIP])

  await expect(method.getByRole('heading', { name: 'Tip', exact: true })).toBeVisible()
  const tips = method.locator('.source-tips > li')
  await expect(tips).toHaveCount(1)
  await expect(tips.first()).toHaveText(TIP)
  await expect(method.locator('.step-num')).toHaveCount(3)
  await expect(method.locator('ol.steps + h4 + .source-tips')).toHaveCount(1)

  await settled()
  await method.getByRole('heading', { name: 'Fremgangsmåde' }).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await shot(page, info, 'rice-bowl-tip')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('several tips are headed Tips', async ({ page }) => {
  const second = 'Laksen kan erstattes af tun.'
  const { method, unknown, errors } = await openMethod(page, [TIP, second])
  await expect(method.getByRole('heading', { name: 'Tips', exact: true })).toBeVisible()
  await expect(method.locator('.source-tips > li')).toHaveText([TIP, second])
  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('no tips, no tip heading', async ({ page }) => {
  const { method } = await openMethod(page, [])
  await expect(method.locator('.source-tips')).toHaveCount(0)
  await expect(method.getByRole('heading', { name: /^Tips?$/ })).toHaveCount(0)
})
