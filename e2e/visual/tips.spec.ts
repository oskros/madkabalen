import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.TIP_SHOTS

const ID = 'kylling-rodfrugter'
const NAME = 'Cornflakes kylling på spyd med sweet chili dip'
const FIRST_TIP = 'Tip: Læg ikke for mange spyd af gangen i gryden, så koger de bare. Giv dem hellere en tur i en varm ovn alle sammen til sidst.'
const MID_TIP = 'TIP: Brug en termometerpind, så olien holder 170 grader.'

function withTips(w: World) {
  const row = w.tables.recipes.find((r) => r.id === ID)!
  Object.assign(row, {
    name: NAME, step_groups: null,
    ingredients: ['2 stk kyllingebryst', '0.5 spsk karry', '0.5 spsk paprika', '2.5 spsk mel', '2 stk æg', '125 g cornflakes', '0.5 l olivenolie', '0.5 flaske sweet chili sauce', '1 stk lime']
      .map((item) => ({ item })),
    instructions: [
      FIRST_TIP,
      'Skær kylling i skiver og vend i karry og paprika. Krydr med salt og peber og lad trække i en times tid.',
      'Bland sweet chili med saft og skal fra lime. Lad det trække i en time.',
      'Varm olien op i en høj gryde.',
      'TIP:', 'Brug en termometerpind, så olien holder 170 grader.',
      'Vend kødet i mel og sæt det på spyd. Dyp dem i pisket æg og vend dem i let knuste cornflakes.',
      'Dyp kødet i den varme olie, til de er gyldenbrune (ca. 5-7 minutter). Servér straks.',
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
