import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.TIP_SHOTS

const ID = 'kylling-rodfrugter'
const NAME = 'Sprøde kyllingestrimler med mangodip'
const FIRST_TIP = 'Tip: Steg kun få strimler ad gangen, ellers falder oliens temperatur. Hold de færdige lune i ovnen ved 100 grader.'
const MID_TIP = 'TIP: Et stegetermometer gør det nemt at holde olien på 170 grader.'

function withTips(w: World) {
  const row = w.tables.recipes.find((r) => r.id === ID)!
  Object.assign(row, {
    name: NAME, step_groups: null,
    ingredients: ['2 stk kyllingebryst', '0.5 spsk karry', '0.5 spsk paprika', '2.5 spsk mel', '2 stk æg', '125 g cornflakes', '0.5 l olivenolie', '1 glas mangochutney', '1 stk lime']
      .map((item) => ({ item })),
    instructions: [
      FIRST_TIP,
      'Skær kyllingen i strimler og vend dem med karry, paprika, salt og peber. Lad dem stå køligt i 30 minutter.',
      'Rør mangochutney med limesaft og lidt revet skal til en dip.',
      'Hæld olien i en tykbundet gryde og varm den op.',
      'TIP:', 'Et stegetermometer gør det nemt at holde olien på 170 grader.',
      'Vend strimlerne først i mel, så i sammenpisket æg og til sidst i grofthakkede cornflakes.',
      'Steg strimlerne gyldne i 4-6 minutter, og lad dem dryppe af på køkkenrulle.',
    ],
    step_kinds: ['tip', null, null, null, 'tip_label', 'tip', null, null],
  })
  for (const fn of ['recipe_cards', 'browse_recipes'] as const) {
    const rows = w.rpc[fn] as (args: Record<string, unknown>) => Record<string, unknown>[]
    w.rpc[fn] = (args) => rows(args).map((r) => (r.id === ID ? { ...r, name: NAME } : r))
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

test('a tip stays in its place unnumbered, and the steps around it are numbered without it', async ({ page }, info) => {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled } = await boot(page, { tweak: withTips, hash: '#opskrifter' }, false)
  await page.locator('.recipe-card', { hasText: NAME }).first().click()
  const method = dialog(page).locator('section.method')
  await expect(method.getByText(FIRST_TIP)).toBeVisible()

  const items = method.locator('.steps > li')
  await expect(items).toHaveCount(7)
  await expect(items.nth(0)).toHaveClass(/step-tip/)
  await expect(items.nth(0).getByRole('img', { name: 'Tip' })).toBeVisible()
  await expect(items.nth(0).locator('.step-num')).toHaveCount(0)
  await expect(items.nth(1).locator('.step-num')).toHaveText('1')
  await expect(items.nth(3).locator('.step-num')).toHaveText('3')
  await expect(items.nth(4)).toHaveClass(/step-tip/)
  await expect(items.nth(4)).toContainText(MID_TIP)
  await expect(items.nth(5).locator('.step-num')).toHaveText('4')
  await expect(method.locator('.step-num')).toHaveCount(5)
  await expect(method.locator('.step-num').last()).toHaveText('5')

  await settled()
  await method.getByRole('heading', { name: 'Fremgangsmåde' }).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await shot(page, info, 'recipe-tips')
  await items.nth(4).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await shot(page, info, 'recipe-tips-mid')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
