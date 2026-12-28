import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SOAK_SHOTS

const ID = 'linsedal'
const NAME = 'Kikærteburger med chilimayo'
const NOTE = 'Udblød kikærterne i køleskabet i 10-12 timer.'
const AMOUNT_NOTE = 'Udblød ca. {g} tørrede kikærter i køleskabet i 10-12 timer.'
const INGREDIENTS = ['30 g bredbladet persille', '200 g udblødte kikærter', '200 g ærter fra frost (optøet)', '1 tsk stødt spidskommen', '2 spsk citronsaft']

function burger(w: World) {
  w.tables.households[0].servings = 3
  const row = w.tables.recipes.find((r) => r.id === ID)!
  Object.assign(row, {
    name: NAME, servings: '2', ingredients: INGREDIENTS.map((item) => ({ item })), step_groups: null,
    instructions: ['Blend kikærter, ærter og krydderier.', 'Form bøfferne og steg dem gyldne.'],
    pre_prep_minutes: 600, pre_prep_note: NOTE, post_prep_minutes: null, post_prep_note: null,
  })
  for (const fn of ['recipe_cards', 'browse_recipes'] as const) {
    const rows = w.rpc[fn] as (args: Record<string, unknown>) => Record<string, unknown>[]
    w.rpc[fn] = (args) => rows(args).map((r) => (r.id === ID ? { ...r, name: NAME, pre_prep_minutes: 600 } : r))
  }
  w.rpc.recipe_soak_lines = (args: Record<string, unknown>) => ((args.p_ids as string[]).includes(ID)
    ? [{ recipe_id: ID, line_index: 1, soaked: true, dried_grams: 100, note: AMOUNT_NOTE }]
    : [])
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await dialog(page).locator('.pre-prep').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const size = info.project.name.startsWith('phone') ? '390' : '1280'
  await page.screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('soaked chickpeas: the line and the soak note name the dried weight, for the servings shown', async ({ page, isMobile }, info) => {
  const { unknown, errors, settled } = await boot(page, { tweak: burger, hash: '#madplan/p-uge50' }, !isMobile)
  await page.locator('li.day[data-date="2026-12-10"] .dish').click()
  await expect(dialog(page).getByRole('heading', { name: NAME })).toBeVisible()
  const count = dialog(page).getByRole('textbox', { name: 'Personer' })
  const line = dialog(page).locator('.ing tr:not(.ing-group)').nth(1)
  const banner = dialog(page).locator('.pre-prep-row.prep')

  await expect(count).toHaveValue('3')
  await expect(line).toHaveText('300 gudblødte kikærter (ca. 150 g tørrede)')
  await expect(banner).toContainText('I aften kl. 20')
  await expect(banner).toContainText('Udblød ca. 150 g tørrede kikærter i køleskabet i 10-12 timer.')
  await settled()
  await shot(page, info, 'soak-3')

  await count.fill('2')
  await count.blur()
  await expect(line, 'the source amount is already the recipe own').toHaveText('200 gudblødte kikærter (ca. 100 g tørrede)')
  await expect(banner).toContainText('Udblød ca. 100 g tørrede kikærter')
  await settled()
  await shot(page, info, 'soak-2')

  await count.fill('4')
  await count.blur()
  await expect(line).toHaveText('400 gudblødte kikærter (ca. 200 g tørrede)')
  await expect(banner).toContainText('Udblød ca. 200 g tørrede kikærter')
  await settled()
  await shot(page, info, 'soak-4')

  await expect(dialog(page).locator('.ing tr:not(.ing-group)').first(), 'other lines get nothing').not.toContainText('tørrede')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
